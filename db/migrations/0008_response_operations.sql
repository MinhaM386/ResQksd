-- Phase 5B; requires isolated verification and explicit production approval.
BEGIN;
ALTER TABLE response.dispatch_assignment
  ADD COLUMN accepted_by uuid REFERENCES iam.user_account(user_id),
  ADD COLUMN accepted_at timestamptz,
  ADD CONSTRAINT assignment_acceptance_pair CHECK ((accepted_by IS NULL) = (accepted_at IS NULL));
CREATE UNIQUE INDEX assignment_active_vehicle_uk ON response.dispatch_assignment(vehicle_id)
  WHERE vehicle_id IS NOT NULL AND assignment_status IN ('assigned','en_route','on_scene');
CREATE UNIQUE INDEX assignment_active_boat_uk ON response.dispatch_assignment(boat_id)
  WHERE boat_id IS NOT NULL AND assignment_status IN ('assigned','en_route','on_scene');

CREATE TABLE incident.escalation (
  escalation_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  escalated_by uuid NOT NULL REFERENCES iam.user_account(user_id), reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX escalation_incident_ix ON incident.escalation(incident_id,created_at DESC);
CREATE TABLE relief.resource_request (
  request_id uuid PRIMARY KEY DEFAULT uuidv7(), camp_id uuid NOT NULL REFERENCES relief.camp(camp_id),
  resource_definition_id uuid NOT NULL REFERENCES asset.resource_definition(resource_definition_id),
  quantity numeric(14,3) NOT NULL CHECK(quantity>0), unit_code text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','fulfilled','cancelled')),
  requested_by uuid NOT NULL REFERENCES iam.user_account(user_id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX relief_request_camp_ix ON relief.resource_request(camp_id,created_at DESC);
CREATE TABLE asset.unit_availability (
  availability_id uuid PRIMARY KEY DEFAULT uuidv7(),
  vehicle_id uuid REFERENCES asset.vehicle(vehicle_id), boat_id uuid REFERENCES asset.boat(boat_id),
  status text NOT NULL CHECK(status IN ('available','unavailable','unknown')),
  reported_by uuid NOT NULL REFERENCES iam.user_account(user_id), reported_at timestamptz NOT NULL DEFAULT now(),
  CHECK(num_nonnulls(vehicle_id,boat_id)=1)
);
CREATE INDEX unit_availability_vehicle_ix ON asset.unit_availability(vehicle_id,reported_at DESC);
CREATE INDEX unit_availability_boat_ix ON asset.unit_availability(boat_id,reported_at DESC);
ALTER TABLE incident.escalation OWNER TO resqksd_owner;
ALTER TABLE relief.resource_request OWNER TO resqksd_owner;
ALTER TABLE asset.unit_availability OWNER TO resqksd_owner;

INSERT INTO ref.incident_category(code,name) VALUES ('FLOOD','Flood'),('FIRE','Fire'),('MEDICAL','Medical emergency'),('OTHER','Other') ON CONFLICT(code) DO NOTHING;
INSERT INTO ref.department(code,name) VALUES ('LOCAL_AUTHORITY','Kasaragod Local Authorities'),('DISTRICT_ADMIN','Kasaragod District Administration') ON CONFLICT(code) DO NOTHING;
GRANT USAGE ON SCHEMA incident,response,audit TO resqksd_app;
GRANT SELECT ON ref.incident_category,ref.department,iam.user_department,core.organization,asset.resource_definition,asset.resource_stock,asset.resource_availability,asset.unit_availability TO resqksd_app;
GRANT SELECT,INSERT ON incident.status_history,incident.escalation,response.field_report,response.additional_resource_request,relief.camp_status_history,relief.resource_request TO resqksd_app;
GRANT SELECT,INSERT,UPDATE ON incident.report,response.dispatch,response.dispatch_assignment TO resqksd_app;
GRANT INSERT ON core.location,asset.resource_availability,asset.unit_availability,iam.user_department,audit.event TO resqksd_app;
GRANT SELECT ON response.dispatch_assignment TO resqksd_app;
INSERT INTO ingest.schema_migration(version,checksum) VALUES ('0008_response_operations',NULL);
COMMIT;
