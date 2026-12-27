import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { AuthRequest } from '../auth/auth.guard';
import { Database } from '../database';
import { DepartmentMessageDto } from './communications.dto';

type Actor=AuthRequest['user'];
type DbClient=Pick<PoolClient,'query'>;
const oversight=(actor:Actor)=>actor.roles.some(r=>['ADMIN','DEOC_COORDINATOR','DISTRICT_COLLECTOR'].includes(r));
@Injectable()
export class CommunicationsService {
  constructor(private readonly db:Database) {}
  async notifyIncident(client:DbClient,actorId:string,incidentId:string,event:string):Promise<void> {
    await client.query(`INSERT INTO comms.notification(user_id,channel,payload,status,sent_at)
      SELECT DISTINCT recipients.user_id,'in_app',jsonb_build_object('event',$3::text,'incidentId',$2::text),'sent',clock_timestamp()
      FROM (
        SELECT reporter_user_id AS user_id FROM incident.report WHERE incident_id=$2 AND reporter_user_id IS NOT NULL
        UNION SELECT ud.user_id FROM response.dispatch d JOIN iam.user_department ud USING(department_id)
          WHERE d.incident_id=$2 AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())
        UNION SELECT ur.user_id FROM iam.user_role ur JOIN ref.role r USING(role_id) WHERE r.code IN ('ADMIN','DEOC_COORDINATOR')
          AND ur.valid_from<=now() AND (ur.valid_until IS NULL OR ur.valid_until>now())
      ) recipients JOIN iam.user_account u ON u.user_id=recipients.user_id AND u.active
      WHERE recipients.user_id<>$1`,[actorId,incidentId,event]);
  }
  async notifyDepartment(client:DbClient,actorId:string,departmentId:string,event:string,messageId:string):Promise<void> {
    await client.query(`INSERT INTO comms.notification(user_id,channel,payload,status,sent_at)
      SELECT DISTINCT ud.user_id,'in_app',jsonb_build_object('event',$3::text,'messageId',$4::text),'sent',clock_timestamp()
      FROM iam.user_department ud JOIN iam.user_account u USING(user_id)
      WHERE ud.department_id=$2 AND ud.user_id<>$1 AND u.active AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())`,[actorId,departmentId,event,messageId]);
  }
  async list(actor:Actor) {
    const r=await this.db.query(`SELECT notification_id AS id,payload,status,created_at,read_at FROM comms.notification
      WHERE user_id=$1 AND channel='in_app' ORDER BY created_at DESC,notification_id DESC LIMIT 100`,[actor.id]);
    return {data:r.rows};
  }
  async unreadCount(actorId:string):Promise<number> {
    const r=await this.db.query<{count:string}>("SELECT count(*) FROM comms.notification WHERE user_id=$1 AND channel='in_app' AND read_at IS NULL",[actorId]);
    return Number(r.rows[0].count);
  }
  async markRead(actor:Actor,id:string) {
    const r=await this.db.query(`UPDATE comms.notification SET read_at=COALESCE(read_at,clock_timestamp()),status='read'
      WHERE notification_id=$1 AND user_id=$2 AND channel='in_app' RETURNING notification_id AS id,read_at`,[id,actor.id]);
    if(!r.rows[0]) throw new NotFoundException('Notification not found');return {data:r.rows[0]};
  }
  async sendMessage(actor:Actor,dto:DepartmentMessageDto) {
    if(dto.senderDepartmentId===dto.recipientDepartmentId) throw new BadRequestException('Departments must differ');
    return this.db.transaction(async client=>{
      const departments=await client.query('SELECT count(*)::integer AS n FROM ref.department WHERE department_id=ANY($1::uuid[]) AND active',[[dto.senderDepartmentId,dto.recipientDepartmentId]]);
      if(departments.rows[0].n!==2) throw new BadRequestException('Unknown department');
      if(!actor.roles.some(r=>['ADMIN','DEOC_COORDINATOR'].includes(r))) {
        const m=await client.query('SELECT 1 FROM iam.user_department WHERE user_id=$1 AND department_id=$2 AND valid_from<=now() AND (valid_until IS NULL OR valid_until>now())',[actor.id,dto.senderDepartmentId]);
        if(!m.rowCount) throw new ForbiddenException('Sender department membership required');
      }
      const r=await client.query<{message_id:string}>('INSERT INTO comms.department_message(sender_user_id,sender_department_id,recipient_department_id,body) VALUES($1,$2,$3,$4) RETURNING message_id',[actor.id,dto.senderDepartmentId,dto.recipientDepartmentId,dto.body.trim()]);
      await this.notifyDepartment(client,actor.id,dto.recipientDepartmentId,'department.message',r.rows[0].message_id);
      await client.query("INSERT INTO audit.event(actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,'department_message.created','comms.department_message',$2,$3::jsonb)",[actor.id,r.rows[0].message_id,JSON.stringify({senderDepartmentId:dto.senderDepartmentId,recipientDepartmentId:dto.recipientDepartmentId})]);
      return {id:r.rows[0].message_id};
    });
  }
  async messages(actor:Actor) {
    const r=await this.db.query(`SELECT m.message_id AS id,m.sender_department_id,m.recipient_department_id,m.body,m.created_at FROM comms.department_message m
      WHERE $2::boolean OR EXISTS (SELECT 1 FROM iam.user_department ud WHERE ud.user_id=$1 AND ud.department_id IN (m.sender_department_id,m.recipient_department_id)
        AND ud.valid_from<=now() AND (ud.valid_until IS NULL OR ud.valid_until>now())) ORDER BY m.created_at DESC LIMIT 100`,[actor.id,oversight(actor)]);
    return {data:r.rows};
  }
  async auditHistory() {
    const r=await this.db.query('SELECT audit_event_id AS id,occurred_at,actor_user_id,action,entity_type,entity_id FROM audit.event ORDER BY occurred_at DESC LIMIT 100');
    return {data:r.rows};
  }
  async reliefReport() {
    const r=await this.db.query(`SELECT c.camp_id AS id,f.name,c.capacity_people,s.status,s.occupancy_people,s.recorded_at
      FROM relief.camp c JOIN core.facility f USING(facility_id) LEFT JOIN LATERAL
      (SELECT status,occupancy_people,recorded_at FROM relief.camp_status_history h WHERE h.camp_id=c.camp_id ORDER BY recorded_at DESC,camp_status_history_id DESC LIMIT 1) s ON true ORDER BY f.name,c.camp_id LIMIT 100`);
    return {data:r.rows,meta:{note:'Unreported status and occupancy are unknown'}};
  }
}
