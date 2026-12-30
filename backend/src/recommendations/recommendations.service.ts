import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { AuthRequest } from '../auth/auth.guard';
import { Database } from '../database';
import { OperationsService } from '../operations/operations.service';
import { RoutingService } from '../routing/routing.service';

type Actor=AuthRequest['user'];
type Kind='vehicle'|'boat'|'stock';
export type CandidateRow={id:string;kind:Kind;name:string|null;department_id:string|null;department_code:string|null;facility_id:string|null;facility_type:string|null;has_location:boolean;condition_status:string|null;reported_status:string|null;available_quantity:string|null;unit_code:string|null;reported_at:Date|string|null;last_released_at:Date|string|null};
type RouteInfo={status:'routed'|'unroutable'|'unavailable'|'missing_location'|'not_checked';distanceMetres:number|null;durationSeconds:number|null};
type Candidate={id:string;kind:Kind;name:string;department:{id:string|null;code:string|null};originFacilityId:string|null;availability:{state:'fresh'|'stale'|'unknown';reportedStatus:string|null;reportedAt:string|null;availableQuantity:number|null;unitCode:string|null};suitability:{state:'type_match'|'unknown';basis:string;capabilityVerified:false};departmentFit:'policy_match'|'unknown';condition:string|null;route:RouteInfo;reasons:string[]};
const central=(actor:Actor)=>actor.roles.some(r=>['ADMIN','DEOC_COORDINATOR','DISTRICT_COLLECTOR'].includes(r));
const MAX_ROWS=500,MAX_ROUTING_FACILITIES=40;
const policy:Record<string,string[]>={FIRE:['FIRE_RESCUE','HEALTH','POLICE'],FLOOD:['FIRE_RESCUE','HEALTH','POLICE','LOCAL_AUTHORITY'],MEDICAL:['HEALTH','FIRE_RESCUE','POLICE']};
const fireLabels=new Set(['water tender unit (fire engine)','mini mtu (fire engine)','mini water tender','motor cycle (water mist)']);

// These are explicit label comparisons, not capability assertions or dispatch approval.
export function suitability(category:string,row:Pick<CandidateRow,'kind'|'name'>):Candidate['suitability'] {
  const name=(row.name??'').trim().toLowerCase();
  if(category==='FIRE' && row.kind==='vehicle' && fireLabels.has(name))return {state:'type_match',basis:'Recorded vehicle type matches a fire-response label; capability must be verified.',capabilityVerified:false};
  if(category==='FLOOD' && row.kind==='boat')return {state:'type_match',basis:'Recorded resource kind is boat; flood suitability and crew must be verified.',capabilityVerified:false};
  if(['FIRE','FLOOD','MEDICAL'].includes(category) && row.kind==='vehicle' && name==='ambulance')return {state:'type_match',basis:'Recorded vehicle type is ambulance; the need for medical support, equipment and staffing must be verified.',capabilityVerified:false};
  return {state:'unknown',basis:'No verified capability mapping exists for this resource and incident.',capabilityVerified:false};
}
export function freshness(row:CandidateRow,severity:string,now:number):Candidate['availability'] {
  const quantity=row.kind==='stock' && row.available_quantity!==null?Number(row.available_quantity):null;
  const time=row.reported_at===null?NaN:new Date(row.reported_at).getTime();
  const released=row.last_released_at===null?NaN:new Date(row.last_released_at).getTime();
  const limitMs=(['critical','high'].includes(severity)?30:60)*60*1000;
  const reportedAt=Number.isFinite(time)?new Date(time).toISOString():null;
  const status=row.kind==='stock'?(quantity===null||!Number.isFinite(quantity)?null:quantity>0?'available':'unavailable'):row.reported_status;
  let state:Candidate['availability']['state']='unknown';
  if(status==='available' && Number.isFinite(time) && time<=now)state=now-time>limitMs || (Number.isFinite(released)&&released>=time)?'stale':'fresh';
  return {state,reportedStatus:status,reportedAt,availableQuantity:quantity!==null&&Number.isFinite(quantity)?quantity:null,unitCode:row.unit_code};
}
const ROUTABLE=new Set(['fire_station','police_station','hospital','relief_camp']);
const candidateSql=`WITH candidates AS (
 SELECT v.vehicle_id AS id,'vehicle'::text AS kind,v.vehicle_type AS name,o.department_id,dep.code AS department_code,
 f.facility_id,f.facility_type,(l.geog IS NOT NULL) AS has_location,v.condition_status,a.status AS reported_status,NULL::numeric AS available_quantity,NULL::text AS unit_code,a.reported_at,
 (SELECT max(x.released_at) FROM response.dispatch_assignment x WHERE x.vehicle_id=v.vehicle_id) AS last_released_at
 FROM asset.vehicle v JOIN core.facility f ON f.facility_id=v.home_facility_id LEFT JOIN core.location l ON l.location_id=f.location_id LEFT JOIN core.organization o USING(organization_id) LEFT JOIN ref.department dep ON dep.department_id=o.department_id
 LEFT JOIN LATERAL (SELECT status,reported_at FROM asset.unit_availability x WHERE x.vehicle_id=v.vehicle_id ORDER BY reported_at DESC,availability_id DESC LIMIT 1) a ON true
 WHERE v.condition_status NOT IN ('unfit','under_repair') AND NOT EXISTS (SELECT 1 FROM response.dispatch_assignment x WHERE x.vehicle_id=v.vehicle_id AND x.assignment_status IN ('assigned','en_route','on_scene'))
 UNION ALL
 SELECT b.boat_id,'boat',b.boat_type,o.department_id,dep.code,NULL::uuid,NULL::text,false,NULL::text,a.status,NULL::numeric,NULL::text,a.reported_at,
 (SELECT max(x.released_at) FROM response.dispatch_assignment x WHERE x.boat_id=b.boat_id)
 FROM asset.boat b LEFT JOIN core.facility station ON station.facility_id=b.police_station_id LEFT JOIN core.organization o ON o.organization_id=station.organization_id LEFT JOIN ref.department dep ON dep.department_id=o.department_id
 LEFT JOIN LATERAL (SELECT status,reported_at FROM asset.unit_availability x WHERE x.boat_id=b.boat_id ORDER BY reported_at DESC,availability_id DESC LIMIT 1) a ON true
 WHERE NOT EXISTS (SELECT 1 FROM response.dispatch_assignment x WHERE x.boat_id=b.boat_id AND x.assignment_status IN ('assigned','en_route','on_scene'))
 UNION ALL
 SELECT s.resource_stock_id,'stock',d.name,o.department_id,dep.code,f.facility_id,f.facility_type,(l.geog IS NOT NULL),NULL::text,NULL::text,a.available_quantity,s.unit_code,a.reported_at,
 (SELECT max(x.released_at) FROM response.dispatch_assignment x WHERE x.resource_stock_id=s.resource_stock_id)
 FROM asset.resource_stock s JOIN asset.resource_definition d USING(resource_definition_id) JOIN core.facility f ON f.facility_id=s.facility_id LEFT JOIN core.location l ON l.location_id=f.location_id LEFT JOIN core.organization o USING(organization_id) LEFT JOIN ref.department dep ON dep.department_id=o.department_id
 LEFT JOIN LATERAL (SELECT available_quantity,reported_at FROM asset.resource_availability x WHERE x.resource_stock_id=s.resource_stock_id ORDER BY reported_at DESC,availability_id DESC LIMIT 1) a ON true
 WHERE d.active AND NOT EXISTS (SELECT 1 FROM response.dispatch_assignment x WHERE x.resource_stock_id=s.resource_stock_id AND x.assignment_status IN ('assigned','en_route','on_scene'))
) SELECT * FROM candidates u WHERE ($2::boolean OR EXISTS (SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$1 AND ud.department_id=u.department_id AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())))
 AND (u.kind='stock' AND (u.available_quantity IS NULL OR u.available_quantity>0) OR u.kind<>'stock' AND COALESCE(u.reported_status,'unknown')<>'unavailable')
 ORDER BY u.kind,u.id LIMIT $3`;

@Injectable()
export class RecommendationsService {
  constructor(private readonly db:Database,private readonly ops:OperationsService,private readonly routing:RoutingService) {}
  async forIncident(actor:Actor,id:string) {
    const incident=(await this.ops.incident(actor,id)).data;
    if(incident.verification_status!=='verified' || !['active','in_progress'].includes(String(incident.current_status)))throw new ConflictException('Recommendations require a verified active incident');
    const categoryResult=await this.db.query<{code:string}>('SELECT code FROM ref.incident_category WHERE incident_category_id=$1',[incident.category_id]);
    const category=categoryResult.rows[0]?.code??'UNKNOWN',severity=String(incident.severity),now=Date.now();
    const result=await this.db.query<CandidateRow>(candidateSql,[actor.id,central(actor),MAX_ROWS+1]);
    const truncated=result.rows.length>MAX_ROWS;
    const items:Candidate[]=result.rows.slice(0,MAX_ROWS).map(row=>{
      const availability=freshness(row,severity,now),fit=suitability(category,row);
      const departmentFit=policy[category]?.includes(row.department_code??'')?'policy_match':'unknown';
      const route:RouteInfo={status:row.has_location && row.facility_id && ROUTABLE.has(row.facility_type??'')?'not_checked':'missing_location',distanceMetres:null,durationSeconds:null};
      return {id:row.id,kind:row.kind,name:row.name||'Unknown',department:{id:row.department_id,code:row.department_code},originFacilityId:row.facility_id,availability,suitability:fit,departmentFit,condition:row.condition_status,route,reasons:[]};
    });
    const initialOrder=(a:Candidate,b:Candidate)=>Number(a.suitability.state!=='type_match')-Number(b.suitability.state!=='type_match') || Number(a.departmentFit!=='policy_match')-Number(b.departmentFit!=='policy_match') || Number(a.availability.state!=='fresh')-Number(b.availability.state!=='fresh') || a.id.localeCompare(b.id);
    items.sort(initialOrder);
    const incidentLocation=incident.location as {type?:string;coordinates?:unknown}|null;
    const hasIncidentLocation=incidentLocation?.type==='Point' && Array.isArray(incidentLocation.coordinates) && incidentLocation.coordinates.length>=2;
    const facilityIds=[...new Set(items.filter(item=>item.route.status==='not_checked'&&item.originFacilityId).map(item=>item.originFacilityId!))];
    const checked=facilityIds.slice(0,MAX_ROUTING_FACILITIES),routeResults=new Map<string,RouteInfo>();
    if(hasIncidentLocation){
      for(let offset=0;offset<checked.length;offset+=4){
        await Promise.all(checked.slice(offset,offset+4).map(async facilityId=>{
          try {
            const response=await this.routing.matrix(actor,{facilityIds:[facilityId],incidentId:id});const route=response.data.results[0];
            if(route && typeof route.distanceMetres==='number' && Number.isFinite(route.distanceMetres) && route.distanceMetres>=0 && typeof route.durationSeconds==='number' && Number.isFinite(route.durationSeconds) && route.durationSeconds>=0)routeResults.set(facilityId,{status:'routed',distanceMetres:route.distanceMetres,durationSeconds:route.durationSeconds});
            else routeResults.set(facilityId,{status:'unroutable',distanceMetres:null,durationSeconds:null});
          } catch(error){routeResults.set(facilityId,{status:error instanceof UnprocessableEntityException?'unroutable':'unavailable',distanceMetres:null,durationSeconds:null});}
        }));
      }
    }
    for(const item of items){
      if(item.route.status==='not_checked')item.route=hasIncidentLocation?(routeResults.get(item.originFacilityId!)??item.route):{status:'missing_location',distanceMetres:null,durationSeconds:null};
      item.reasons=[item.suitability.basis,`Department fit: ${item.departmentFit}.`,`Availability: ${item.availability.state}.`,`Road route: ${item.route.status}.`,item.originFacilityId?'Origin is a recorded facility, not a verified current position.':'No verified routing origin is available.','Manual DEOC approval and current availability verification are required.'];
      if(item.kind==='vehicle'&&item.condition==='unknown')item.reasons.push('Recorded vehicle condition is unknown.');
    }
    const eligible=(x:Candidate)=>x.suitability.state==='type_match' && x.departmentFit==='policy_match' && x.availability.state==='fresh' && x.route.status==='routed' && !(x.kind==='vehicle'&&x.condition==='unknown');
    const recommendations=items.filter(eligible).sort((a,b)=>a.route.durationSeconds!-b.route.durationSeconds! || a.route.distanceMetres!-b.route.distanceMetres! || a.id.localeCompare(b.id)).map((x,i)=>({...x,rank:i+1}));
    const requiresReview=items.filter(x=>!eligible(x)).sort(initialOrder);
    return {data:{incident:{id,category,severity},recommendations,requiresReview,meta:{asOf:new Date(now).toISOString(),availabilityMaxAgeMinutes:['critical','high'].includes(severity)?30:60,candidatesTruncated:truncated,routingFacilitiesLimit:MAX_ROUTING_FACILITIES,routingFacilitiesChecked:hasIncidentLocation?checked.length:0,routingFacilitiesSkipped:hasIncidentLocation?Math.max(0,facilityIds.length-checked.length):facilityIds.length,incidentLocationAvailable:hasIncidentLocation,scope:central(actor)?'all departments':'current department memberships',limitations:['Ranked results include only evaluated candidates; limits, missing data and routing failures can make the ranking incomplete.','Type matching is provisional; capabilities, crew and current location are not verified.','Estimates omit live traffic, floods, landslides and emergency privileges.','Results are a read-only snapshot and do not reserve resources.']}}};
  }
}
