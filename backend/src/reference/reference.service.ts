import { Injectable, NotFoundException } from '@nestjs/common';
import { Database } from '../database';
import { ListQuery, NearbyQuery } from './reference.dto';

// Each selectable field is explicit: no source rows, boat-party PII or inferred availability.
const queries:Record<string,string> = {
  taluks: `SELECT t.taluk_id AS id,t.name,t.taluk_id,NULL::uuid AS village_id,to_jsonb(t)->>'district_id' AS district_id FROM ref.taluk t`,
  villages: `SELECT v.village_id AS id,v.name,v.taluk_id,v.village_id,v.local_admin_unit_id FROM ref.village v`,
  departments: `SELECT d.department_id AS id,d.name,NULL::uuid AS taluk_id,NULL::uuid AS village_id,d.code FROM ref.department d WHERE d.active`,
  'administrative-areas': `SELECT a.local_admin_unit_id AS id,a.name,NULL::uuid AS taluk_id,NULL::uuid AS village_id,a.unit_type,a.district_id FROM ref.local_admin_unit a`,
  facilities: `SELECT f.facility_id AS id,f.name,v.taluk_id,l.village_id,f.facility_type,f.source_identifier,
    CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location FROM core.facility f LEFT JOIN core.location l USING(location_id) LEFT JOIN ref.village v USING(village_id)`,
  'fire-stations': `SELECT f.facility_id AS id,f.name,v.taluk_id,l.village_id,COALESCE(v.name,NULLIF(l.address_text,'')) AS locality,s.source_station_id,s.reported_operational_vehicle_count,
    CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location FROM core.fire_station s JOIN core.facility f USING(facility_id) LEFT JOIN core.location l USING(location_id) LEFT JOIN ref.village v USING(village_id)`,
  'police-stations': `SELECT f.facility_id AS id,f.name,v.taluk_id,l.village_id,COALESCE(v.name,NULLIF(l.address_text,'')) AS locality,s.source_station_id,s.station_type,
    CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location FROM core.police_station s JOIN core.facility f USING(facility_id) LEFT JOIN core.location l USING(location_id) LEFT JOIN ref.village v USING(village_id)`,
  hospitals: `SELECT f.facility_id AS id,f.name,v.taluk_id,l.village_id,COALESCE(v.name,NULLIF(l.address_text,'')) AS locality,h.emergency_beds_source_text,h.ambulance_source_text,h.available_24_7_source_text,
    CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location FROM core.hospital h JOIN core.facility f USING(facility_id) LEFT JOIN core.location l USING(location_id) LEFT JOIN ref.village v USING(village_id)`,
  'relief-camps': `SELECT c.camp_id AS id,f.facility_id,f.name,v.taluk_id,l.village_id,COALESCE(v.name,NULLIF(l.address_text,'')) AS locality,c.capacity_people,c.capacity_source_text,c.toilet_count,c.toilets_source_text,c.disabled_friendly_source_text,
    CASE WHEN l.geog IS NULL THEN NULL ELSE ST_AsGeoJSON(l.geog::geometry)::jsonb END AS location FROM relief.camp c JOIN core.facility f USING(facility_id) LEFT JOIN core.location l USING(location_id) LEFT JOIN ref.village v USING(village_id)`,
  'fire-vehicles': `SELECT v.vehicle_id AS id,v.vehicle_type AS name,NULL::uuid AS taluk_id,NULL::uuid AS village_id,v.home_facility_id,v.source_vehicle_id,v.condition_status FROM asset.vehicle v`,
  'rescue-boats': `SELECT b.boat_id AS id,COALESCE(b.boat_type,'Unknown') AS name,NULL::uuid AS taluk_id,NULL::uuid AS village_id,b.propulsion_source_text,b.ownership_type,b.max_capacity,b.police_station_id FROM asset.boat b`,
};
@Injectable()
export class ReferenceService {
  constructor(private readonly db:Database) {}
  private source(kind:string):string { const query=queries[kind]; if (!query) throw new NotFoundException('Unknown resource'); return query; }
  async list(kind:string,q:ListQuery) {
    const source=this.source(kind); const term=q.search ? `%${q.search.replace(/[\\%_]/g,'\\$&')}%` : null;
    const where=`($1::text IS NULL OR name ILIKE $1) AND ($2::uuid IS NULL OR taluk_id=$2) AND ($3::uuid IS NULL OR village_id=$3)`;
    const params=[term,q.talukId ?? null,q.villageId ?? null];
    const total=await this.db.query<{total:string}>(`SELECT count(*) AS total FROM (${source}) s WHERE ${where}`,params);
    const rows=await this.db.query(`SELECT * FROM (${source}) s WHERE ${where} ORDER BY name,id LIMIT $4 OFFSET $5`,[...params,q.limit,(q.page-1)*q.limit]);
    return {data:rows.rows,meta:{page:q.page,limit:q.limit,total:Number(total.rows[0].total)}};
  }
  async detail(kind:string,id:string) {
    const result=await this.db.query(`SELECT * FROM (${this.source(kind)}) s WHERE id=$1`,[id]);
    if (!result.rows[0]) throw new NotFoundException('Record not found');
    return {data:result.rows[0]};
  }
  async nearby(q:NearbyQuery) {
    const rows=await this.db.query(`WITH origin AS (SELECT ST_SetSRID(ST_MakePoint($1,$2),4326)::geography AS point)
      SELECT f.facility_id AS id,f.name,f.facility_type,ST_AsGeoJSON(l.geog::geometry)::jsonb AS location,
      round(ST_Distance(l.geog,origin.point)::numeric,1) AS straight_line_metres
      FROM core.facility f JOIN core.location l USING(location_id) CROSS JOIN origin
      WHERE l.geog IS NOT NULL AND ST_DWithin(l.geog,origin.point,$3)
      ORDER BY l.geog <-> origin.point LIMIT $4`,[q.longitude,q.latitude,q.radiusMeters,q.limit]);
    return {data:rows.rows,meta:{distance:'straight-line metres; not road travel distance',radiusMeters:q.radiusMeters}};
  }
}
