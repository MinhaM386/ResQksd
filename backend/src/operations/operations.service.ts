import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { Database } from '../database';
import { AuthRequest } from '../auth/auth.guard';
import { AvailabilityDto, CampRequestDto, CampStatusDto, CreateIncidentDto, DispatchDto, IncidentListDto, ResourceListDto } from './operations.dto';
import { CommunicationsService } from '../communications/communications.service';

type Actor=AuthRequest['user'];
type DbClient=Pick<PoolClient,'query'>;
const central=(actor:Actor)=>actor.roles.some(r=>['ADMIN','DEOC_COORDINATOR'].includes(r));
const oversight=(actor:Actor)=>central(actor)||actor.roles.includes('DISTRICT_COLLECTOR');
const transitions:Record<string,string[]>={reported:['active','cancelled'],active:['in_progress','cancelled'],in_progress:['resolved','cancelled'],resolved:['closed'],closed:[],cancelled:[]};

@Injectable()
export class OperationsService {
  constructor(private readonly db:Database,private readonly comms:CommunicationsService) {}
  private async audit(client:DbClient,actor:Actor,action:string,type:string,id:string,details:Record<string,unknown>={}) {
    await client.query('INSERT INTO audit.event(actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,$3,$4,$5::jsonb)',[actor.id,action,type,id,JSON.stringify(details)]);
  }
  private async departmentAllowed(client:DbClient,actor:Actor,departmentId:string) {
    if (central(actor)) return;
    const result=await client.query(`SELECT 1 FROM iam.user_department WHERE user_id=$1 AND department_id=$2 AND valid_from<=now() AND (valid_until IS NULL OR valid_until>now())`,[actor.id,departmentId]);
    if (!result.rowCount) throw new ForbiddenException('Department membership required');
  }
  private async incidentVisible(client:DbClient,actor:Actor,id:string,lock=false) {
    const result=await client.query<{incident_id:string;reporter_user_id:string;current_status:string;verification_status:string}>(`SELECT incident_id,reporter_user_id,current_status,verification_status FROM incident.report i WHERE i.incident_id=$1 AND
      ($3::boolean OR i.reporter_user_id=$2 OR EXISTS (SELECT 1 FROM response.dispatch d JOIN iam.user_department ud ON ud.department_id=d.department_id
      WHERE d.incident_id=i.incident_id AND ud.user_id=$2 AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now()))) ${lock?'FOR UPDATE OF i':''}`,[id,actor.id,oversight(actor)]);
    if (!result.rows[0]) throw new NotFoundException('Incident not found');
    return result.rows[0];
  }
  async categories() { return {data:(await this.db.query('SELECT incident_category_id AS id,code,name FROM ref.incident_category WHERE active ORDER BY name')).rows}; }
  async createIncident(actor:Actor,dto:CreateIncidentDto) {
    return this.db.transaction(async client=>{
      const category=await client.query('SELECT 1 FROM ref.incident_category WHERE incident_category_id=$1 AND active',[dto.categoryId]);
      if (!category.rowCount) throw new BadRequestException('Unknown incident category');
      const loc=await client.query<{location_id:string}>(`INSERT INTO core.location(geog) VALUES(ST_SetSRID(ST_MakePoint($1,$2),4326)::geography) RETURNING location_id`,[dto.longitude,dto.latitude]);
      const incident=await client.query<{incident_id:string}>(`INSERT INTO incident.report(reporter_user_id,category_id,location_id,description,severity) VALUES($1,$2,$3,$4,$5) RETURNING incident_id`,[actor.id,dto.categoryId,loc.rows[0].location_id,dto.description.trim(),dto.severity]);
      const id=incident.rows[0].incident_id;
      await client.query("INSERT INTO incident.status_history(incident_id,to_status,changed_by) VALUES($1,'reported',$2)",[id,actor.id]);
      await this.audit(client,actor,'incident.created','incident.report',id,{status:'reported'});
      await this.comms.notifyIncident(client,actor.id,id,'incident.created');
      return {id};
    });
  }
  async incidents(actor:Actor,q:IncidentListDto) {
    const result=await this.db.query(`SELECT i.incident_id AS id,i.category_id,i.severity,i.verification_status,i.current_status,i.reported_at,
      CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location
      FROM incident.report i JOIN core.location l ON l.location_id=i.location_id WHERE ($2::boolean OR i.reporter_user_id=$1 OR EXISTS
      (SELECT 1 FROM response.dispatch d JOIN iam.user_department ud ON ud.department_id=d.department_id WHERE d.incident_id=i.incident_id AND ud.user_id=$1 AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))
      ORDER BY i.reported_at DESC,i.incident_id LIMIT $3 OFFSET $4`,[actor.id,oversight(actor),q.limit,(q.page-1)*q.limit]);
    return {data:result.rows,meta:{page:q.page,limit:q.limit}};
  }
  async incident(actor:Actor,id:string) {
    return this.db.transaction(async client=>{
      await this.incidentVisible(client,actor,id);
      const r=await client.query(`SELECT i.incident_id AS id,i.category_id,i.description,i.severity,i.verification_status,i.current_status,i.reported_at,
        CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location FROM incident.report i JOIN core.location l USING(location_id) WHERE i.incident_id=$1`,[id]);
      return {data:r.rows[0]};
    });
  }
  async history(actor:Actor,id:string) {
    return this.db.transaction(async client=>{
      await this.incidentVisible(client,actor,id);
      const r=await client.query('SELECT incident_status_history_id AS id,from_status,to_status,changed_at,note FROM incident.status_history WHERE incident_id=$1 ORDER BY changed_at,incident_status_history_id',[id]);
      return {data:r.rows};
    });
  }
  async verify(actor:Actor,id:string,status:string) {
    return this.db.transaction(async client=>{
      const current=await this.incidentVisible(client,actor,id,true);
      if (current.current_status!=='reported' || !['unverified','needs_information'].includes(current.verification_status)) throw new ConflictException('Incident cannot be verified in its current state');
      await client.query('UPDATE incident.report SET verification_status=$2,verified_by=$3,verified_at=now() WHERE incident_id=$1',[id,status,actor.id]);
      await this.comms.notifyIncident(client,actor.id,id,'incident.verification');
      await this.audit(client,actor,'incident.verification','incident.report',id,{verificationStatus:status}); return {id,verificationStatus:status};
    });
  }
  async classify(actor:Actor,id:string,categoryId:string,severity:string) {
    return this.db.transaction(async client=>{
      const incident=await this.incidentVisible(client,actor,id,true);
      if (['closed','cancelled'].includes(incident.current_status)) throw new ConflictException('Closed incidents cannot be classified');
      const category=await client.query('SELECT 1 FROM ref.incident_category WHERE incident_category_id=$1 AND active',[categoryId]);
      if (!category.rowCount) throw new BadRequestException('Unknown incident category');
      await client.query('UPDATE incident.report SET category_id=$2,severity=$3 WHERE incident_id=$1',[id,categoryId,severity]);
      await this.audit(client,actor,'incident.classified','incident.report',id,{categoryId,severity}); return {id,categoryId,severity};
    });
  }
  async escalations(actor:Actor) {
    if (!oversight(actor)) throw new ForbiddenException();
    const r=await this.db.query('SELECT escalation_id AS id,incident_id,reason,created_at FROM incident.escalation ORDER BY created_at DESC LIMIT 100');
    return {data:r.rows};
  }
  async transition(actor:Actor,id:string,status:string,note?:string) {
    return this.db.transaction(async client=>{
      const incident=await this.incidentVisible(client,actor,id,true);
      if (!transitions[incident.current_status]?.includes(status)) throw new ConflictException('Invalid incident status transition');
      if (status==='active' && incident.verification_status!=='verified') throw new ConflictException('Incident must be verified before activation');
      if (['resolved','closed'].includes(status)) {
        const active=await client.query(`SELECT 1 FROM response.dispatch d JOIN response.dispatch_assignment a USING(dispatch_id) WHERE d.incident_id=$1 AND a.assignment_status IN ('assigned','en_route','on_scene') LIMIT 1`,[id]);
        if (active.rowCount) throw new ConflictException('Active assignments must be released first');
      }
      await client.query('UPDATE incident.report SET current_status=$2 WHERE incident_id=$1',[id,status]);
      await client.query('INSERT INTO incident.status_history(incident_id,from_status,to_status,changed_by,note) VALUES($1,$2,$3,$4,$5)',[id,incident.current_status,status,actor.id,note??null]);
      await this.comms.notifyIncident(client,actor.id,id,'incident.status');
      await this.audit(client,actor,'incident.transition','incident.report',id,{from:incident.current_status,to:status}); return {id,status};
    });
  }
  async escalate(actor:Actor,id:string,reason:string) {
    return this.db.transaction(async client=>{
      const incident=await this.incidentVisible(client,actor,id,true);
      if (['closed','cancelled'].includes(incident.current_status)) throw new ConflictException('Closed incidents cannot be escalated');
      const r=await client.query<{escalation_id:string}>('INSERT INTO incident.escalation(incident_id,escalated_by,reason) VALUES($1,$2,$3) RETURNING escalation_id',[id,actor.id,reason]);
      await this.comms.notifyIncident(client,actor.id,id,'incident.escalated');
      await this.audit(client,actor,'incident.escalated','incident.escalation',r.rows[0].escalation_id,{incidentId:id}); return {id:r.rows[0].escalation_id};
    });
  }
  async stocks(actor:Actor,q:ResourceListDto) {
    const rows=await this.db.query(`SELECT s.resource_stock_id AS id,s.facility_id,s.resource_definition_id,d.name,s.baseline_quantity,s.unit_code,o.department_id,
      a.available_quantity,a.deployed_quantity,a.damaged_quantity,a.unavailable_quantity,a.reported_at AS availability_reported_at
      FROM asset.resource_stock s JOIN asset.resource_definition d USING(resource_definition_id)
      JOIN core.facility f ON f.facility_id=s.facility_id LEFT JOIN core.organization o USING(organization_id)
      LEFT JOIN LATERAL (SELECT available_quantity,deployed_quantity,damaged_quantity,unavailable_quantity,reported_at FROM asset.resource_availability a WHERE a.resource_stock_id=s.resource_stock_id ORDER BY a.reported_at DESC,a.availability_id DESC LIMIT 1) a ON true
      WHERE ($2::boolean OR EXISTS(SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$1 AND ud.department_id=o.department_id AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))
      AND ($3::text IS NULL OR d.name ILIKE $3) AND ($4::uuid IS NULL OR o.department_id=$4) ORDER BY d.name,s.resource_stock_id LIMIT $5 OFFSET $6`,[actor.id,oversight(actor),q.search?`%${q.search.replace(/[\\%_]/g,'\\$&')}%`:null,q.departmentId??null,q.limit,(q.page-1)*q.limit]);
    return {data:rows.rows,meta:{page:q.page,limit:q.limit,availability:'latest reported snapshot; null means unknown'}};
  }
  async units(actor:Actor,q:ResourceListDto) {
    const r=await this.db.query(`WITH units AS (
      SELECT v.vehicle_id AS id,'vehicle' AS kind,v.vehicle_type AS name,o.department_id FROM asset.vehicle v JOIN core.facility f ON f.facility_id=v.home_facility_id LEFT JOIN core.organization o USING(organization_id)
      UNION ALL SELECT b.boat_id,'boat',COALESCE(b.boat_type,'Unknown'),o.department_id FROM asset.boat b LEFT JOIN core.facility f ON f.facility_id=b.police_station_id LEFT JOIN core.organization o USING(organization_id))
      SELECT u.id,u.kind,u.name,u.department_id,a.status AS reported_status,a.reported_at,
      EXISTS(SELECT 1 FROM response.dispatch_assignment x WHERE (x.vehicle_id=u.id AND u.kind='vehicle' OR x.boat_id=u.id AND u.kind='boat') AND x.assignment_status IN ('assigned','en_route','on_scene')) AS actively_assigned
      FROM units u LEFT JOIN LATERAL (SELECT status,reported_at FROM asset.unit_availability v WHERE (v.vehicle_id=u.id AND u.kind='vehicle' OR v.boat_id=u.id AND u.kind='boat') ORDER BY reported_at DESC,availability_id DESC LIMIT 1) a ON true
      WHERE ($2::boolean OR EXISTS(SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$1 AND ud.department_id=u.department_id AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))
      AND ($3::text IS NULL OR u.name ILIKE $3) AND ($4::uuid IS NULL OR u.department_id=$4) ORDER BY u.name,u.id LIMIT $5 OFFSET $6`,[actor.id,oversight(actor),q.search?`%${q.search.replace(/[\\%_]/g,'\\$&')}%`:null,q.departmentId??null,q.limit,(q.page-1)*q.limit]);
    return {data:r.rows,meta:{page:q.page,limit:q.limit,availability:'Reported status is not necessarily current; unreported status is null'}};
  }
  private async stockDepartment(client:DbClient,id:string):Promise<{department_id:string|null;baseline_quantity:string|null}> {
    const r=await client.query<{department_id:string|null;baseline_quantity:string|null}>(`SELECT o.department_id,s.baseline_quantity FROM asset.resource_stock s JOIN core.facility f USING(facility_id) LEFT JOIN core.organization o USING(organization_id) WHERE s.resource_stock_id=$1`,[id]);
    if (!r.rows[0]) throw new NotFoundException('Resource stock not found'); return r.rows[0];
  }
  private async lockResource(client:DbClient,id:string) { await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 78124))',[id]); }
  async recordStockAvailability(actor:Actor,id:string,dto:AvailabilityDto) {
    return this.db.transaction(async client=>{
      await this.lockResource(client,id);
      const stock=await this.stockDepartment(client,id);
      if (!stock.department_id) throw new ConflictException('Resource department is unknown');
      await this.departmentAllowed(client,actor,stock.department_id);
      if (stock.baseline_quantity===null) throw new ConflictException('Baseline quantity must be verified first');
      if (dto.available+dto.deployed+dto.damaged+dto.unavailable>Number(stock.baseline_quantity)+1e-9) throw new BadRequestException('Reported quantities exceed baseline');
      const r=await client.query<{availability_id:string}>(`INSERT INTO asset.resource_availability(resource_stock_id,available_quantity,deployed_quantity,damaged_quantity,unavailable_quantity,reported_by,reported_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()) RETURNING availability_id`,[id,dto.available,dto.deployed,dto.damaged,dto.unavailable,actor.id]);
      await this.audit(client,actor,'resource.availability','asset.resource_stock',id,{availabilityId:r.rows[0].availability_id}); return {id:r.rows[0].availability_id};
    });
  }
  private async unitDepartment(client:DbClient,kind:'vehicle'|'boat',id:string):Promise<string> {
    const sql=kind==='vehicle' ? `SELECT o.department_id FROM asset.vehicle x JOIN core.facility f ON f.facility_id=x.home_facility_id LEFT JOIN core.organization o USING(organization_id) WHERE x.vehicle_id=$1` :
      `SELECT o.department_id FROM asset.boat x LEFT JOIN core.facility f ON f.facility_id=x.police_station_id LEFT JOIN core.organization o USING(organization_id) WHERE x.boat_id=$1`;
    const r=await client.query<{department_id:string|null}>(sql,[id]);
    if (!r.rows[0]) throw new NotFoundException('Unit not found');
    if (!r.rows[0].department_id) throw new ConflictException('Unit department is not verified');
    return r.rows[0].department_id;
  }
  async unitAvailability(actor:Actor,kind:'vehicle'|'boat',id:string,status:string) {
    return this.db.transaction(async client=>{
      await this.lockResource(client,id);
      const department=await this.unitDepartment(client,kind,id); await this.departmentAllowed(client,actor,department);
      const r=await client.query<{availability_id:string}>(`INSERT INTO asset.unit_availability(${kind==='vehicle'?'vehicle_id':'boat_id'},status,reported_by,reported_at) VALUES($1,$2,$3,clock_timestamp()) RETURNING availability_id`,[id,status,actor.id]);
      await this.audit(client,actor,'resource.unit_availability',`asset.${kind}`,id,{status}); return {id:r.rows[0].availability_id,status};
    });
  }
  async dispatch(actor:Actor,dto:DispatchDto) {
    const ids=[dto.vehicleId,dto.boatId,dto.resourceStockId].filter(Boolean);
    if (ids.length!==1) throw new BadRequestException('Exactly one resource target is required');
    if (dto.resourceStockId ? dto.quantity===undefined : dto.quantity!==undefined) throw new BadRequestException('Quantity is required only for stock resources');
    const resourceId=ids[0] as string;
    try {
      return await this.db.transaction(async client=>{
        const inc=await this.incidentVisible(client,actor,dto.incidentId,true);
        if (inc.verification_status!=='verified' || !['active','in_progress'].includes(inc.current_status)) throw new ConflictException('Incident must be verified and active');
        await this.lockResource(client,resourceId);
        if (dto.resourceStockId) {
          const stock=await this.stockDepartment(client,resourceId);
          if (stock.department_id!==dto.departmentId) throw new ConflictException('Resource does not belong to department');
          const a=await client.query<{available_quantity:string|null;fresh:boolean}>(`SELECT a.available_quantity,NOT EXISTS (SELECT 1 FROM response.dispatch_assignment x WHERE x.resource_stock_id=$1 AND x.released_at IS NOT NULL AND x.released_at>=a.reported_at) AS fresh
            FROM asset.resource_availability a WHERE a.resource_stock_id=$1 ORDER BY a.reported_at DESC,a.availability_id DESC LIMIT 1`,[resourceId]);
          if (!a.rows[0] || a.rows[0].available_quantity===null || !a.rows[0].fresh) throw new ConflictException('Resource availability must be verified after its last deployment');
          const used=await client.query<{total:string}>(`SELECT COALESCE(sum(quantity),0) AS total FROM response.dispatch_assignment WHERE resource_stock_id=$1 AND assignment_status IN ('assigned','en_route','on_scene')`,[resourceId]);
          if (Number(used.rows[0].total)+(dto.quantity as number)>Number(a.rows[0].available_quantity)+1e-9) throw new ConflictException('Insufficient reported availability');
        } else {
          const kind=dto.vehicleId?'vehicle':'boat';
          if (await this.unitDepartment(client,kind,resourceId)!==dto.departmentId) throw new ConflictException('Unit does not belong to department');
          const field=kind==='vehicle'?'vehicle_id':'boat_id';
          const available=await client.query<{status:string;fresh:boolean}>(`SELECT a.status,NOT EXISTS (SELECT 1 FROM response.dispatch_assignment x WHERE x.${field}=$1 AND x.released_at IS NOT NULL AND x.released_at>=a.reported_at) AS fresh
            FROM asset.unit_availability a WHERE a.${field}=$1 ORDER BY a.reported_at DESC,a.availability_id DESC LIMIT 1`,[resourceId]);
          if (available.rows[0]?.status!=='available' || !available.rows[0].fresh) throw new ConflictException('Unit availability must be verified after its last deployment');
        }
        const dispatch=await client.query<{dispatch_id:string}>(`INSERT INTO response.dispatch(incident_id,department_id,approval_status,approved_by,approved_at,dispatched_at) VALUES($1,$2,'approved',$3,now(),now()) RETURNING dispatch_id`,[dto.incidentId,dto.departmentId,actor.id]);
        const assignment=await client.query<{assignment_id:string}>(`INSERT INTO response.dispatch_assignment(dispatch_id,vehicle_id,boat_id,resource_stock_id,quantity) VALUES($1,$2,$3,$4,$5) RETURNING assignment_id`,[dispatch.rows[0].dispatch_id,dto.vehicleId??null,dto.boatId??null,dto.resourceStockId??null,dto.quantity??null]);
        await this.comms.notifyIncident(client,actor.id,dto.incidentId,'assignment.created');
        await this.audit(client,actor,'dispatch.approved','response.dispatch',dispatch.rows[0].dispatch_id,{incidentId:dto.incidentId,assignmentId:assignment.rows[0].assignment_id});
        return {id:dispatch.rows[0].dispatch_id,assignmentId:assignment.rows[0].assignment_id};
      });
    } catch(error) {
      if ((error as {code?:string}).code==='23505') throw new ConflictException('Resource already assigned');
      throw error;
    }
  }
  async assignments(actor:Actor) {
    const r=await this.db.query(`SELECT a.assignment_id AS id,a.dispatch_id,a.assignment_status,a.vehicle_id,a.boat_id,a.resource_stock_id,a.quantity,a.accepted_at,d.incident_id,d.department_id
      FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id)
      WHERE ($2::boolean OR EXISTS(SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$1 AND ud.department_id=d.department_id AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now()))) ORDER BY a.assigned_at DESC LIMIT 100`,[actor.id,oversight(actor)]);
    return {data:r.rows};
  }
  private async assignment(client:DbClient,actor:Actor,id:string) {
    const key=await client.query<{resource_id:string;department_id:string}>(`SELECT COALESCE(a.vehicle_id,a.boat_id,a.resource_stock_id) AS resource_id,d.department_id FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id) WHERE a.assignment_id=$1`,[id]);
    if (!key.rows[0]) throw new NotFoundException('Assignment not found');
    await this.departmentAllowed(client,actor,key.rows[0].department_id);
    await this.lockResource(client,key.rows[0].resource_id);
    const r=await client.query<{assignment_id:string;dispatch_id:string;department_id:string;incident_id:string;assignment_status:string;accepted_at:Date|null}>(`SELECT a.assignment_id,d.dispatch_id,d.department_id,d.incident_id,a.assignment_status,a.accepted_at FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id) WHERE a.assignment_id=$1 FOR UPDATE OF a`,[id]);
    if (!r.rows[0]) throw new NotFoundException('Assignment not found');
    await this.departmentAllowed(client,actor,r.rows[0].department_id); return r.rows[0];
  }
  async accept(actor:Actor,id:string) {
    return this.db.transaction(async client=>{
      const a=await this.assignment(client,actor,id);
      if (a.assignment_status!=='assigned' || a.accepted_at) throw new ConflictException('Assignment cannot be accepted');
      await client.query('UPDATE response.dispatch_assignment SET accepted_by=$2,accepted_at=now() WHERE assignment_id=$1',[id,actor.id]);
      await this.comms.notifyIncident(client,actor.id,a.incident_id,'assignment.accepted');
      await this.audit(client,actor,'assignment.accepted','response.dispatch_assignment',id); return {id,accepted:true};
    });
  }
  async assignmentStatus(actor:Actor,id:string,status:string) {
    return this.db.transaction(async client=>{
      const a=await this.assignment(client,actor,id);
      const valid:Record<string,string[]>={assigned:['en_route','cancelled'],en_route:['on_scene','released','cancelled'],on_scene:['released'],released:[],cancelled:[]};
      if (!valid[a.assignment_status]?.includes(status)) throw new ConflictException('Invalid assignment status transition');
      if (status==='en_route' && !a.accepted_at) throw new ConflictException('Assignment must be accepted first');
      await client.query("UPDATE response.dispatch_assignment SET assignment_status=$2,released_at=CASE WHEN $2 IN ('released','cancelled') THEN clock_timestamp() ELSE released_at END WHERE assignment_id=$1",[id,status]);
      if (['released','cancelled'].includes(status)) await client.query(`UPDATE response.dispatch d SET approval_status='closed',closed_at=now() WHERE d.dispatch_id=$1
        AND NOT EXISTS (SELECT 1 FROM response.dispatch_assignment x WHERE x.dispatch_id=d.dispatch_id AND x.assignment_status IN ('assigned','en_route','on_scene'))`,[a.dispatch_id]);
      await this.comms.notifyIncident(client,actor.id,a.incident_id,'assignment.status');
      await this.audit(client,actor,'assignment.transition','response.dispatch_assignment',id,{from:a.assignment_status,to:status}); return {id,status};
    });
  }
  async fieldReport(actor:Actor,id:string,body:string) {
    return this.db.transaction(async client=>{
      const a=await this.assignment(client,actor,id);
      if (!['assigned','en_route','on_scene'].includes(a.assignment_status) || !a.accepted_at) throw new ConflictException('Active accepted assignment required');
      const r=await client.query<{field_report_id:string}>(`INSERT INTO response.field_report(incident_id,dispatch_id,author_id,body) SELECT d.incident_id,d.dispatch_id,$2,$3 FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id) WHERE a.assignment_id=$1 RETURNING field_report_id`,[id,actor.id,body]);
      await this.comms.notifyIncident(client,actor.id,a.incident_id,'assignment.progress');
      await this.audit(client,actor,'field_report.created','response.field_report',r.rows[0].field_report_id,{incidentId:a.incident_id}); return {id:r.rows[0].field_report_id};
    });
  }
  async fieldReports(actor:Actor,id:string) {
    const visible=await this.db.query(`SELECT d.dispatch_id FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id) WHERE a.assignment_id=$1 AND
      ($3::boolean OR EXISTS(SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$2 AND ud.department_id=d.department_id AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))`,[id,actor.id,oversight(actor)]);
    if (!visible.rows[0]) throw new NotFoundException('Assignment not found');
    const r=await this.db.query('SELECT field_report_id AS id,body,reported_at FROM response.field_report WHERE dispatch_id=$1 ORDER BY reported_at,field_report_id',[visible.rows[0].dispatch_id]);
    return {data:r.rows};
  }
  async campStatus(actor:Actor,id:string,dto:CampStatusDto) {
    return this.db.transaction(async client=>{
      // Serialize status writers without granting mutable camp records.
      await this.lockResource(client,id);
      const c=await client.query<{capacity_people:number|null}>('SELECT capacity_people FROM relief.camp WHERE camp_id=$1',[id]);
      if (!c.rows[0]) throw new NotFoundException('Camp not found');
      if (dto.occupancyPeople!==undefined && dto.occupancyPeople!==null && c.rows[0].capacity_people!==null && dto.occupancyPeople>c.rows[0].capacity_people) throw new BadRequestException('Occupancy exceeds known capacity');
      const r=await client.query<{camp_status_history_id:string}>(`INSERT INTO relief.camp_status_history(camp_id,status,occupancy_people,recorded_by,note) VALUES($1,$2,$3,$4,$5) RETURNING camp_status_history_id`,[id,dto.status,dto.occupancyPeople??null,actor.id,dto.note??null]);
      await this.audit(client,actor,'camp.status','relief.camp',id,{status:dto.status}); return {id:r.rows[0].camp_status_history_id};
    });
  }
  async currentCamp(id:string) {
    const r=await this.db.query(`SELECT c.camp_id AS id,c.capacity_people,c.capacity_source_text,s.status,s.occupancy_people,s.recorded_at
      FROM relief.camp c LEFT JOIN LATERAL (SELECT status,occupancy_people,recorded_at FROM relief.camp_status_history h WHERE h.camp_id=c.camp_id ORDER BY recorded_at DESC,camp_status_history_id DESC LIMIT 1) s ON true WHERE c.camp_id=$1`,[id]);
    if (!r.rows[0]) throw new NotFoundException('Camp not found'); return {data:r.rows[0]};
  }
  async campCapacity(actor:Actor,id:string,capacity:number) {
    return this.db.transaction(async client=>{
      await this.lockResource(client,id);
      const c=await client.query<{capacity_people:number|null}>('SELECT capacity_people FROM relief.camp WHERE camp_id=$1',[id]);
      if (!c.rows[0]) throw new NotFoundException('Camp not found');
      const last=await client.query<{occupancy_people:number|null}>(`SELECT occupancy_people FROM relief.camp_status_history WHERE camp_id=$1 ORDER BY recorded_at DESC,camp_status_history_id DESC LIMIT 1`,[id]);
      if(last.rows[0]?.occupancy_people!==null && last.rows[0]?.occupancy_people!==undefined && last.rows[0].occupancy_people>capacity) throw new ConflictException('Capacity is below the most recent recorded occupancy');
      await client.query('UPDATE relief.camp SET capacity_people=$2 WHERE camp_id=$1',[id,capacity]);
      await this.audit(client,actor,'camp.capacity','relief.camp',id,{previous:c.rows[0].capacity_people,capacity});return {id,capacityPeople:capacity};
    });
  }
  async campRequest(actor:Actor,id:string,dto:CampRequestDto) {
    return this.db.transaction(async client=>{
      const c=await client.query('SELECT 1 FROM relief.camp WHERE camp_id=$1',[id]); if (!c.rowCount) throw new NotFoundException('Camp not found');
      const resource=await client.query('SELECT 1 FROM asset.resource_definition WHERE resource_definition_id=$1 AND active',[dto.resourceDefinitionId]);
      if (!resource.rowCount) throw new BadRequestException('Unknown resource');
      const r=await client.query<{request_id:string}>('INSERT INTO relief.resource_request(camp_id,resource_definition_id,quantity,unit_code,requested_by) VALUES($1,$2,$3,$4,$5) RETURNING request_id',[id,dto.resourceDefinitionId,dto.quantity,dto.unitCode,actor.id]);
      await this.audit(client,actor,'camp.resource_request','relief.resource_request',r.rows[0].request_id,{campId:id}); return {id:r.rows[0].request_id};
    });
  }
  async dashboard(actor:Actor) {
    const incident=await this.db.query<{count:string;geocoded:string}>(`SELECT count(*) AS count,count(*) FILTER (WHERE l.geog IS NOT NULL) AS geocoded FROM incident.report i JOIN core.location l USING(location_id) WHERE i.current_status IN ('reported','active','in_progress') AND ($2::boolean OR i.reporter_user_id=$1 OR EXISTS (SELECT 1 FROM response.dispatch d JOIN iam.user_department ud ON ud.department_id=d.department_id WHERE d.incident_id=i.incident_id AND ud.user_id=$1 AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))`,[actor.id,oversight(actor)]);
    const base={activeIncidents:Number(incident.rows[0].count),geocodedActiveIncidents:Number(incident.rows[0].geocoded)};
    if (!oversight(actor) && !actor.roles.some(r=>['FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY'].includes(r))) return {data:base};
    const assignments=await this.db.query<{pending:string;deployed:string}>(`SELECT count(*) FILTER (WHERE a.assignment_status='assigned' AND a.accepted_at IS NULL) AS pending,count(*) FILTER (WHERE a.assignment_status IN ('en_route','on_scene')) AS deployed
      FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id) WHERE ($2::boolean OR EXISTS (SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$1 AND ud.department_id=d.department_id AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))`,[actor.id,oversight(actor)]);
    const result:Record<string,unknown>={...base,pendingAssignments:Number(assignments.rows[0].pending),deployedAssignments:Number(assignments.rows[0].deployed)};
    if (oversight(actor)) {
      const relief=await this.db.query<{camps:string;open:string;occupancy_reports:string;occupancy_total:string|null}>(`SELECT count(*) AS camps,count(*) FILTER (WHERE s.status IN ('open','full')) AS open,
        count(s.occupancy_people) AS occupancy_reports,sum(s.occupancy_people) AS occupancy_total FROM relief.camp c
        LEFT JOIN LATERAL (SELECT status,occupancy_people FROM relief.camp_status_history h WHERE h.camp_id=c.camp_id ORDER BY recorded_at DESC,camp_status_history_id DESC LIMIT 1) s ON true`);
      const units=await this.db.query<{available:string;reported:string}>(`SELECT count(*) FILTER (WHERE u.status='available' AND NOT EXISTS
        (SELECT 1 FROM response.dispatch_assignment x WHERE (x.vehicle_id=u.vehicle_id AND u.vehicle_id IS NOT NULL OR x.boat_id=u.boat_id AND u.boat_id IS NOT NULL)
         AND (x.assignment_status IN ('assigned','en_route','on_scene') OR x.released_at>=u.reported_at))) AS available,count(*) AS reported FROM
        (SELECT DISTINCT ON (vehicle_id,boat_id) vehicle_id,boat_id,status,reported_at FROM asset.unit_availability ORDER BY vehicle_id,boat_id,reported_at DESC,availability_id DESC) u`);
      const geo=await this.db.query<{count:string}>('SELECT count(*) FROM core.facility f JOIN core.location l USING(location_id) WHERE l.geog IS NOT NULL');
      Object.assign(result,{campCount:Number(relief.rows[0].camps),reportedOpenCamps:Number(relief.rows[0].open),campsWithOccupancyReports:Number(relief.rows[0].occupancy_reports),reportedOccupancyTotal:relief.rows[0].occupancy_total===null?null:Number(relief.rows[0].occupancy_total),reportedAvailableUnits:Number(units.rows[0].available),unitsWithAvailabilityReports:Number(units.rows[0].reported),geocodedFacilities:Number(geo.rows[0].count)});
    }
    return {data:result,meta:{availability:'Counts reflect recorded reports, not unreported or live availability'}};
  }
}
