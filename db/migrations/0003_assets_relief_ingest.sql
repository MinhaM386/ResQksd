BEGIN;

CREATE TABLE IF NOT EXISTS asset.vehicle (
  vehicle_id uuid PRIMARY KEY DEFAULT uuidv7(), home_facility_id uuid NOT NULL REFERENCES core.fire_station(facility_id),
  source_vehicle_id text NOT NULL UNIQUE, registration_number text NOT NULL UNIQUE, vehicle_type text NOT NULL,
  make text, model text, condition_status text NOT NULL CHECK (condition_status IN ('fit','unfit','under_repair','unknown')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS asset.boat (
  boat_id uuid PRIMARY KEY DEFAULT uuidv7(), home_facility_id uuid REFERENCES core.facility(facility_id),
  police_station_id uuid REFERENCES core.police_station(facility_id), source_serial text NOT NULL UNIQUE,
  boat_type text, propulsion_source_text text NOT NULL, ownership_type text NOT NULL,
  max_capacity integer CHECK (max_capacity IS NULL OR max_capacity > 0), police_station_limit_source_text text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS secure.boat_party (
  boat_party_id uuid PRIMARY KEY DEFAULT uuidv7(), boat_id uuid NOT NULL REFERENCES asset.boat(boat_id),
  party_role text NOT NULL CHECK (party_role IN ('owner','proprietor')), name text, address text, phone text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT boat_party_role_uk UNIQUE (boat_id, party_role)
);
CREATE TABLE IF NOT EXISTS asset.resource_definition (
  resource_definition_id uuid PRIMARY KEY DEFAULT uuidv7(), resource_category_id uuid NOT NULL REFERENCES ref.resource_category(resource_category_id),
  name text NOT NULL, default_unit_code text, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resource_definition_name_uk UNIQUE (resource_category_id, name)
);
CREATE TABLE IF NOT EXISTS asset.resource_stock (
  resource_stock_id uuid PRIMARY KEY DEFAULT uuidv7(), facility_id uuid NOT NULL REFERENCES core.facility(facility_id),
  resource_definition_id uuid NOT NULL REFERENCES asset.resource_definition(resource_definition_id),
  source_identifier text, baseline_quantity numeric(14,3), unit_code text, quantity_source_text text, as_of timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (baseline_quantity IS NULL OR baseline_quantity >= 0),
  CHECK (baseline_quantity IS NULL OR unit_code IS NOT NULL),
  CONSTRAINT resource_stock_source_uk UNIQUE (facility_id, source_identifier)
);
CREATE TABLE IF NOT EXISTS asset.resource_availability (
  availability_id uuid PRIMARY KEY DEFAULT uuidv7(), resource_stock_id uuid NOT NULL REFERENCES asset.resource_stock(resource_stock_id),
  available_quantity numeric(14,3), deployed_quantity numeric(14,3) NOT NULL DEFAULT 0,
  damaged_quantity numeric(14,3) NOT NULL DEFAULT 0, unavailable_quantity numeric(14,3) NOT NULL DEFAULT 0,
  reported_at timestamptz NOT NULL DEFAULT now(), reported_by uuid REFERENCES iam.user_account(user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (available_quantity IS NULL OR available_quantity >= 0), CHECK (deployed_quantity >= 0),
  CHECK (damaged_quantity >= 0), CHECK (unavailable_quantity >= 0)
);

CREATE TABLE IF NOT EXISTS relief.camp (
  camp_id uuid PRIMARY KEY DEFAULT uuidv7(), facility_id uuid NOT NULL UNIQUE REFERENCES core.facility(facility_id),
  source_serial text NOT NULL UNIQUE, camp_type_source_text text, ownership_source_text text,
  capacity_source_text text, capacity_people integer CHECK (capacity_people IS NULL OR capacity_people >= 0),
  toilets_source_text text, toilet_count integer CHECK (toilet_count IS NULL OR toilet_count >= 0),
  disabled_friendly_source_text text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS relief.camp_status_history (
  camp_status_history_id uuid PRIMARY KEY DEFAULT uuidv7(), camp_id uuid NOT NULL REFERENCES relief.camp(camp_id),
  status text NOT NULL CHECK (status IN ('planned','open','full','closed','unknown')),
  occupancy_people integer CHECK (occupancy_people IS NULL OR occupancy_people >= 0), recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid REFERENCES iam.user_account(user_id), note text, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ingest.import_batch (
  import_batch_id uuid PRIMARY KEY DEFAULT uuidv7(), status text NOT NULL CHECK (status IN ('running','completed','failed','review_required')),
  started_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, actor_user_id uuid REFERENCES iam.user_account(user_id), tool_version text,
  CHECK (completed_at IS NULL OR completed_at >= started_at)
);
CREATE TABLE IF NOT EXISTS ingest.source_file (
  source_file_id uuid PRIMARY KEY DEFAULT uuidv7(), import_batch_id uuid NOT NULL REFERENCES ingest.import_batch(import_batch_id),
  original_path text NOT NULL, sha256 bytea NOT NULL, encoding text, header jsonb NOT NULL, row_count integer CHECK (row_count IS NULL OR row_count >= 0),
  received_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT source_file_hash_uk UNIQUE (sha256)
);
CREATE TABLE IF NOT EXISTS ingest.source_row (
  source_row_id uuid PRIMARY KEY DEFAULT uuidv7(), source_file_id uuid NOT NULL REFERENCES ingest.source_file(source_file_id),
  row_number integer NOT NULL CHECK (row_number > 0), raw_data jsonb NOT NULL, row_hash bytea NOT NULL,
  validation_status text NOT NULL DEFAULT 'pending' CHECK (validation_status IN ('pending','valid','review_required','invalid')),
  created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT source_file_row_uk UNIQUE (source_file_id, row_number)
);
CREATE TABLE IF NOT EXISTS ingest.import_issue (
  issue_id uuid PRIMARY KEY DEFAULT uuidv7(), source_row_id uuid NOT NULL REFERENCES ingest.source_row(source_row_id),
  field_name text, severity text NOT NULL CHECK (severity IN ('info','warning','error')), code text NOT NULL, message text NOT NULL,
  resolved_at timestamptz, resolved_by uuid REFERENCES iam.user_account(user_id), created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
);
CREATE TABLE IF NOT EXISTS ingest.entity_source (
  entity_source_id uuid PRIMARY KEY DEFAULT uuidv7(), source_row_id uuid NOT NULL REFERENCES ingest.source_row(source_row_id),
  entity_type text NOT NULL, entity_id uuid NOT NULL, mapping_version text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entity_source_uk UNIQUE (source_row_id, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS vehicle_home_facility_ix ON asset.vehicle(home_facility_id);
CREATE INDEX IF NOT EXISTS boat_home_facility_ix ON asset.boat(home_facility_id);
CREATE INDEX IF NOT EXISTS boat_police_station_ix ON asset.boat(police_station_id);
CREATE INDEX IF NOT EXISTS resource_stock_facility_ix ON asset.resource_stock(facility_id);
CREATE INDEX IF NOT EXISTS resource_stock_definition_ix ON asset.resource_stock(resource_definition_id);
CREATE INDEX IF NOT EXISTS availability_stock_reported_ix ON asset.resource_availability(resource_stock_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS camp_status_history_camp_recorded_ix ON relief.camp_status_history(camp_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS source_file_batch_ix ON ingest.source_file(import_batch_id);
CREATE INDEX IF NOT EXISTS source_row_file_ix ON ingest.source_row(source_file_id);
CREATE INDEX IF NOT EXISTS import_issue_open_ix ON ingest.import_issue(source_row_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS entity_source_entity_ix ON ingest.entity_source(entity_type, entity_id);

ALTER TABLE secure.boat_party ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE TRIGGER vehicle_set_updated_at BEFORE UPDATE ON asset.vehicle FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER boat_set_updated_at BEFORE UPDATE ON asset.boat FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER boat_party_set_updated_at BEFORE UPDATE ON secure.boat_party FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER resource_definition_set_updated_at BEFORE UPDATE ON asset.resource_definition FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER resource_stock_set_updated_at BEFORE UPDATE ON asset.resource_stock FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER camp_set_updated_at BEFORE UPDATE ON relief.camp FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();

INSERT INTO ingest.schema_migration (version, checksum)
VALUES ('0003_assets_relief_ingest', NULL)
ON CONFLICT (version) DO NOTHING;

COMMIT;
