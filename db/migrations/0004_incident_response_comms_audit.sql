BEGIN;

CREATE TABLE IF NOT EXISTS incident.report (
  incident_id uuid PRIMARY KEY DEFAULT uuidv7(), reporter_user_id uuid REFERENCES iam.user_account(user_id),
  category_id uuid NOT NULL REFERENCES ref.incident_category(incident_category_id), location_id uuid NOT NULL REFERENCES core.location(location_id),
  description text NOT NULL, severity text NOT NULL CHECK (severity IN ('low','moderate','high','critical')),
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','verified','rejected','needs_information')),
  current_status text NOT NULL DEFAULT 'reported' CHECK (current_status IN ('reported','active','in_progress','resolved','closed','cancelled')),
  reported_at timestamptz NOT NULL DEFAULT now(), verified_at timestamptz, verified_by uuid REFERENCES iam.user_account(user_id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((verified_at IS NULL) = (verified_by IS NULL))
);
CREATE TABLE IF NOT EXISTS incident.media (
  media_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  object_key text NOT NULL UNIQUE, media_type text NOT NULL, sha256 bytea NOT NULL, captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS incident.status_history (
  incident_status_history_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  from_status text, to_status text NOT NULL, changed_by uuid REFERENCES iam.user_account(user_id), changed_at timestamptz NOT NULL DEFAULT now(), note text
);

CREATE TABLE IF NOT EXISTS response.resource_recommendation (
  recommendation_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  resource_definition_id uuid NOT NULL REFERENCES asset.resource_definition(resource_definition_id),
  requested_quantity numeric(14,3) NOT NULL CHECK (requested_quantity > 0), unit_code text NOT NULL, rationale text,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','accepted','declined','superseded')),
  recommended_by uuid REFERENCES iam.user_account(user_id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS response.dispatch (
  dispatch_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  department_id uuid NOT NULL REFERENCES ref.department(department_id),
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','cancelled','closed')),
  approved_by uuid REFERENCES iam.user_account(user_id), approved_at timestamptz, dispatched_at timestamptz, closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((approved_at IS NULL) = (approved_by IS NULL)), CHECK (closed_at IS NULL OR dispatched_at IS NULL OR closed_at >= dispatched_at)
);
CREATE TABLE IF NOT EXISTS response.dispatch_assignment (
  assignment_id uuid PRIMARY KEY DEFAULT uuidv7(), dispatch_id uuid NOT NULL REFERENCES response.dispatch(dispatch_id),
  vehicle_id uuid REFERENCES asset.vehicle(vehicle_id), boat_id uuid REFERENCES asset.boat(boat_id), resource_stock_id uuid REFERENCES asset.resource_stock(resource_stock_id),
  quantity numeric(14,3), assignment_status text NOT NULL DEFAULT 'assigned' CHECK (assignment_status IN ('assigned','en_route','on_scene','released','cancelled')),
  assigned_at timestamptz NOT NULL DEFAULT now(), released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(vehicle_id, boat_id, resource_stock_id) = 1),
  CHECK (quantity IS NULL OR quantity > 0), CHECK (released_at IS NULL OR released_at >= assigned_at)
);
CREATE TABLE IF NOT EXISTS response.track_point (
  track_point_id uuid PRIMARY KEY DEFAULT uuidv7(), assignment_id uuid NOT NULL REFERENCES response.dispatch_assignment(assignment_id),
  recorded_at timestamptz NOT NULL, geog geography(Point, 4326) NOT NULL,
  accuracy_m numeric(10,2) CHECK (accuracy_m IS NULL OR accuracy_m >= 0), speed_kph numeric(8,2) CHECK (speed_kph IS NULL OR speed_kph >= 0),
  created_at timestamptz NOT NULL DEFAULT now(), CHECK (ST_SRID(geog::geometry) = 4326)
);
CREATE TABLE IF NOT EXISTS response.field_report (
  field_report_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  dispatch_id uuid REFERENCES response.dispatch(dispatch_id), author_id uuid NOT NULL REFERENCES iam.user_account(user_id),
  location_id uuid REFERENCES core.location(location_id), body text NOT NULL, reported_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS response.additional_resource_request (
  request_id uuid PRIMARY KEY DEFAULT uuidv7(), incident_id uuid NOT NULL REFERENCES incident.report(incident_id),
  requested_by uuid NOT NULL REFERENCES iam.user_account(user_id), resource_definition_id uuid NOT NULL REFERENCES asset.resource_definition(resource_definition_id),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0), unit_code text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','fulfilled','declined','cancelled')),
  needed_by timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS comms.alert (
  alert_id uuid PRIMARY KEY DEFAULT uuidv7(), district_id uuid NOT NULL REFERENCES ref.district(district_id),
  alert_type text NOT NULL, severity text NOT NULL CHECK (severity IN ('advisory','watch','warning','critical')),
  body text NOT NULL, valid_from timestamptz NOT NULL DEFAULT now(), valid_until timestamptz, status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','published','expired','cancelled')),
  created_by uuid REFERENCES iam.user_account(user_id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR valid_until > valid_from)
);
CREATE TABLE IF NOT EXISTS comms.notification (
  notification_id uuid PRIMARY KEY DEFAULT uuidv7(), user_id uuid NOT NULL REFERENCES iam.user_account(user_id),
  channel text NOT NULL CHECK (channel IN ('in_app','sms','email','push')), payload jsonb NOT NULL,
  sent_at timestamptz, read_at timestamptz, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','read')),
  created_at timestamptz NOT NULL DEFAULT now(), CHECK (read_at IS NULL OR sent_at IS NULL OR read_at >= sent_at)
);
CREATE TABLE IF NOT EXISTS audit.event (
  audit_event_id uuid PRIMARY KEY DEFAULT uuidv7(), occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES iam.user_account(user_id), action text NOT NULL, entity_type text NOT NULL, entity_id uuid NOT NULL,
  before_data jsonb, after_data jsonb, request_id uuid, ip inet
);

CREATE INDEX IF NOT EXISTS incident_report_status_severity_reported_ix ON incident.report(current_status, severity, reported_at DESC);
CREATE INDEX IF NOT EXISTS incident_report_category_ix ON incident.report(category_id);
CREATE INDEX IF NOT EXISTS incident_report_location_ix ON incident.report(location_id);
CREATE INDEX IF NOT EXISTS incident_media_incident_ix ON incident.media(incident_id);
CREATE INDEX IF NOT EXISTS incident_history_incident_changed_ix ON incident.status_history(incident_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS recommendation_incident_ix ON response.resource_recommendation(incident_id);
CREATE INDEX IF NOT EXISTS dispatch_incident_status_ix ON response.dispatch(incident_id, approval_status);
CREATE INDEX IF NOT EXISTS assignment_dispatch_ix ON response.dispatch_assignment(dispatch_id);
CREATE INDEX IF NOT EXISTS track_point_assignment_recorded_ix ON response.track_point(assignment_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS track_point_geog_gix ON response.track_point USING gist(geog);
CREATE INDEX IF NOT EXISTS field_report_incident_reported_ix ON response.field_report(incident_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS additional_request_incident_status_ix ON response.additional_resource_request(incident_id, status);
CREATE INDEX IF NOT EXISTS alert_district_status_ix ON comms.alert(district_id, status, valid_from DESC);
CREATE INDEX IF NOT EXISTS notification_user_status_ix ON comms.notification(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_event_entity_occurred_ix ON audit.event(entity_type, entity_id, occurred_at DESC);

CREATE OR REPLACE TRIGGER incident_report_set_updated_at BEFORE UPDATE ON incident.report FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER recommendation_set_updated_at BEFORE UPDATE ON response.resource_recommendation FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER dispatch_set_updated_at BEFORE UPDATE ON response.dispatch FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER assignment_set_updated_at BEFORE UPDATE ON response.dispatch_assignment FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER resource_request_set_updated_at BEFORE UPDATE ON response.additional_resource_request FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER alert_set_updated_at BEFORE UPDATE ON comms.alert FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER audit_event_append_only BEFORE UPDATE OR DELETE ON audit.event FOR EACH ROW EXECUTE FUNCTION audit.prevent_mutation();

INSERT INTO ingest.schema_migration (version, checksum)
VALUES ('0004_incident_response_comms_audit', NULL)
ON CONFLICT (version) DO NOTHING;

COMMIT;
