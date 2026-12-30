CREATE EXTENSION postgis;
CREATE SCHEMA ref; CREATE SCHEMA iam; CREATE SCHEMA core; CREATE SCHEMA asset; CREATE SCHEMA incident; CREATE SCHEMA response;
CREATE TABLE ref.incident_category(incident_category_id uuid PRIMARY KEY,code text);
CREATE TABLE ref.department(department_id uuid PRIMARY KEY,code text);
CREATE TABLE iam.user_department(user_id uuid,department_id uuid,valid_from timestamptz,valid_until timestamptz);
CREATE TABLE core.location(location_id uuid PRIMARY KEY,geog geography(Point,4326));
CREATE TABLE core.organization(organization_id uuid PRIMARY KEY,department_id uuid);
CREATE TABLE core.facility(facility_id uuid PRIMARY KEY,organization_id uuid,location_id uuid,facility_type text);
CREATE TABLE asset.vehicle(vehicle_id uuid PRIMARY KEY,home_facility_id uuid,vehicle_type text,condition_status text);
CREATE TABLE asset.boat(boat_id uuid PRIMARY KEY,police_station_id uuid,home_facility_id uuid,boat_type text);
CREATE TABLE asset.resource_definition(resource_definition_id uuid PRIMARY KEY,name text,active boolean);
CREATE TABLE asset.resource_stock(resource_stock_id uuid PRIMARY KEY,resource_definition_id uuid,facility_id uuid,unit_code text);
CREATE TABLE asset.unit_availability(availability_id uuid PRIMARY KEY,vehicle_id uuid,boat_id uuid,status text,reported_at timestamptz);
CREATE TABLE asset.resource_availability(availability_id uuid PRIMARY KEY,resource_stock_id uuid,available_quantity numeric,reported_at timestamptz);
CREATE TABLE incident.report(incident_id uuid PRIMARY KEY,reporter_user_id uuid,category_id uuid,location_id uuid,description text,severity text,verification_status text,current_status text,reported_at timestamptz);
CREATE TABLE response.dispatch(dispatch_id uuid PRIMARY KEY,incident_id uuid,department_id uuid);
CREATE TABLE response.dispatch_assignment(assignment_id uuid PRIMARY KEY,dispatch_id uuid,vehicle_id uuid,boat_id uuid,resource_stock_id uuid,assignment_status text,released_at timestamptz);

INSERT INTO ref.incident_category VALUES ('10000000-0000-4000-8000-000000000001','FIRE');
INSERT INTO ref.department VALUES ('20000000-0000-4000-8000-000000000001','FIRE_RESCUE'),('20000000-0000-4000-8000-000000000002','POLICE'),('20000000-0000-4000-8000-000000000003','HEALTH');
INSERT INTO iam.user_department VALUES ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',now()-interval '1 day',NULL);
INSERT INTO core.location VALUES ('40000000-0000-4000-8000-000000000001',ST_SetSRID(ST_MakePoint(75,12.5),4326)::geography),('40000000-0000-4000-8000-000000000002',ST_SetSRID(ST_MakePoint(75.1,12.4),4326)::geography),('40000000-0000-4000-8000-000000000003',ST_SetSRID(ST_MakePoint(75.2,12.4),4326)::geography);
INSERT INTO core.organization VALUES ('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),('50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002'),('50000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003');
INSERT INTO core.facility VALUES ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','fire_station'),('60000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','fire_station'),('60000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000003','police_station'),('60000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000002','fire_station');
INSERT INTO incident.report VALUES ('70000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000003','Synthetic incident','high','verified','active',now());
INSERT INTO response.dispatch VALUES ('80000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
INSERT INTO asset.vehicle VALUES
 ('90000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','Mini Water Tender','fit'),
 ('90000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000002','Mini Water Tender','fit'),
 ('90000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000001','Mini Water Tender','fit'),
 ('90000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000001','Mini Water Tender','fit'),
 ('90000000-0000-4000-8000-000000000005','60000000-0000-4000-8000-000000000001','Mini Water Tender','fit'),
 ('90000000-0000-4000-8000-000000000006','60000000-0000-4000-8000-000000000001','Jeep','fit'),
 ('90000000-0000-4000-8000-000000000007','60000000-0000-4000-8000-000000000001','Mini Water Tender','unfit'),
 ('90000000-0000-4000-8000-000000000008','60000000-0000-4000-8000-000000000001','Mini Water Tender','fit'),
 ('90000000-0000-4000-8000-000000000009','60000000-0000-4000-8000-000000000004','Ambulance','fit');
INSERT INTO asset.unit_availability VALUES
 ('a0000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001',NULL,'available',now()-interval '5 minutes'),
 ('a0000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000002',NULL,'available',now()-interval '5 minutes'),
 ('a0000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000003',NULL,'available',now()-interval '45 minutes'),
 ('a0000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000004',NULL,'unavailable',now()-interval '5 minutes'),
 ('a0000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000005',NULL,'available',now()-interval '5 minutes'),
 ('a0000000-0000-4000-8000-000000000008','90000000-0000-4000-8000-000000000008',NULL,'available',now()-interval '5 minutes'),
 ('a0000000-0000-4000-8000-000000000009','90000000-0000-4000-8000-000000000009',NULL,'available',now()-interval '5 minutes');
INSERT INTO response.dispatch_assignment VALUES ('b0000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000005',NULL,NULL,'assigned',NULL),('b0000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000008',NULL,NULL,'released',now()-interval '2 minutes');
INSERT INTO asset.boat VALUES ('c0000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000003','Boat');
INSERT INTO asset.resource_definition VALUES ('d0000000-0000-4000-8000-000000000001','Synthetic equipment',true);
INSERT INTO asset.resource_stock VALUES ('e0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003','unit');
INSERT INTO asset.resource_availability VALUES ('f0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001',3,now()-interval '5 minutes');
