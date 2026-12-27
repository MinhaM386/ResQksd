-- Fictional data only. No source CSVs or personal information.
BEGIN;
INSERT INTO ref.department(code,name) VALUES ('FIRE_RESCUE','Synthetic Fire Department'),('POLICE','Synthetic Police Department'),('HEALTH','Synthetic Health Department') ON CONFLICT(code) DO NOTHING;
DO $$
DECLARE d uuid; t uuid; a uuid; v uuid; fire uuid; police uuid; health uuid; localdep uuid; orgf uuid; orgp uuid; orgh uuid; orgl uuid; loc uuid; fs uuid; ps uuid; campfacility uuid; stock uuid; category uuid; def uuid;
BEGIN
INSERT INTO ref.district(name,state_name) VALUES ('Synthetic District','Synthetic State') RETURNING district_id INTO d;
INSERT INTO ref.taluk(district_id,name) VALUES(d,'Synthetic Taluk') RETURNING taluk_id INTO t;
INSERT INTO ref.local_admin_unit(district_id,unit_type,name) VALUES(d,'panchayat','Synthetic Local Authority') RETURNING local_admin_unit_id INTO a;
INSERT INTO ref.village(taluk_id,local_admin_unit_id,name) VALUES(t,a,'Synthetic Village') RETURNING village_id INTO v;
SELECT department_id INTO fire FROM ref.department WHERE code='FIRE_RESCUE';
SELECT department_id INTO police FROM ref.department WHERE code='POLICE';
SELECT department_id INTO health FROM ref.department WHERE code='HEALTH';
SELECT department_id INTO localdep FROM ref.department WHERE code='LOCAL_AUTHORITY';
INSERT INTO core.organization(department_id,name,organization_type) VALUES(fire,'Synthetic Fire Organization','fire') RETURNING organization_id INTO orgf;
INSERT INTO core.organization(department_id,name,organization_type) VALUES(police,'Synthetic Police Organization','police') RETURNING organization_id INTO orgp;
INSERT INTO core.organization(department_id,name,organization_type) VALUES(health,'Synthetic Health Organization','medical') RETURNING organization_id INTO orgh;
INSERT INTO core.organization(department_id,name,organization_type) VALUES(localdep,'Synthetic Relief Organization','relief') RETURNING organization_id INTO orgl;
INSERT INTO core.location(address_text,village_id,geog) VALUES('Synthetic address',v,ST_SetSRID(ST_MakePoint(75.00,12.50),4326)::geography) RETURNING location_id INTO loc;
INSERT INTO core.facility(organization_id,location_id,facility_type,name,source_identifier) VALUES(orgf,loc,'fire_station','Synthetic Fire Station','SYN-FS') RETURNING facility_id INTO fs;
INSERT INTO core.fire_station(facility_id,source_station_id,reported_operational_vehicle_count) VALUES(fs,'SYN-FS',1);
INSERT INTO asset.vehicle(home_facility_id,source_vehicle_id,registration_number,vehicle_type,condition_status) VALUES(fs,'SYN-V1','SYN-0001','Synthetic Fire Vehicle','fit');
INSERT INTO core.location(address_text,village_id,geog) VALUES('Synthetic address',v,ST_SetSRID(ST_MakePoint(75.01,12.51),4326)::geography) RETURNING location_id INTO loc;
INSERT INTO core.facility(organization_id,location_id,facility_type,name,source_identifier) VALUES(orgp,loc,'police_station','Synthetic Police Station','SYN-PS') RETURNING facility_id INTO ps;
INSERT INTO core.police_station(facility_id,source_station_id,station_type) VALUES(ps,'SYN-PS','Synthetic');
INSERT INTO asset.boat(police_station_id,source_serial,boat_type,propulsion_source_text,ownership_type,max_capacity,police_station_limit_source_text) VALUES(ps,'SYN-BOAT','Synthetic Rescue Boat','Synthetic','Synthetic',4,'Synthetic Police Station');
INSERT INTO core.location(address_text,village_id,geog) VALUES('Synthetic address',v,ST_SetSRID(ST_MakePoint(75.02,12.52),4326)::geography) RETURNING location_id INTO loc;
INSERT INTO core.facility(organization_id,location_id,facility_type,name,source_identifier) VALUES(orgh,loc,'hospital','Synthetic Hospital','SYN-HOSP') RETURNING facility_id INTO fs;
INSERT INTO core.hospital(facility_id,source_hospital_id,emergency_beds_source_text,ambulance_source_text,available_24_7_source_text) VALUES(fs,'SYN-HOSP','Synthetic 5 beds','Synthetic yes','Synthetic yes');
INSERT INTO core.location(address_text,village_id,geog) VALUES('Synthetic address',v,ST_SetSRID(ST_MakePoint(75.03,12.53),4326)::geography) RETURNING location_id INTO loc;
INSERT INTO core.facility(organization_id,location_id,facility_type,name,source_identifier) VALUES(orgl,loc,'relief_camp','Synthetic Relief Camp','SYN-CAMP') RETURNING facility_id INTO campfacility;
INSERT INTO relief.camp(facility_id,source_serial,capacity_source_text,capacity_people) VALUES(campfacility,'SYN-CAMP','Synthetic capacity 20',20);
SELECT facility_id INTO fs FROM core.fire_station WHERE source_station_id='SYN-FS';
INSERT INTO ref.resource_category(code,name,asset_kind) VALUES('SYN-EQUIPMENT','Synthetic Equipment','equipment') RETURNING resource_category_id INTO category;
INSERT INTO asset.resource_definition(resource_category_id,name,default_unit_code) VALUES(category,'Synthetic Life Jacket','each') RETURNING resource_definition_id INTO def;
INSERT INTO asset.resource_stock(facility_id,resource_definition_id,source_identifier,baseline_quantity,unit_code) VALUES(fs,def,'SYN-STOCK',10,'each') RETURNING resource_stock_id INTO stock;
INSERT INTO asset.resource_availability(resource_stock_id,available_quantity,deployed_quantity,damaged_quantity,unavailable_quantity) VALUES(stock,10,0,0,0);
END $$;
COMMIT;
