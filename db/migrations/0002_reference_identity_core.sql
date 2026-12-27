BEGIN;

CREATE TABLE IF NOT EXISTS ref.district (
  district_id uuid PRIMARY KEY DEFAULT uuidv7(),
  name text NOT NULL,
  state_name text NOT NULL,
  boundary geometry(MultiPolygon, 4326),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT district_name_state_uk UNIQUE (name, state_name)
);
CREATE TABLE IF NOT EXISTS ref.taluk (
  taluk_id uuid PRIMARY KEY DEFAULT uuidv7(),
  district_id uuid NOT NULL REFERENCES ref.district(district_id),
  name text NOT NULL,
  source_name text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT taluk_name_uk UNIQUE (district_id, name)
);
CREATE TABLE IF NOT EXISTS ref.local_admin_unit (
  local_admin_unit_id uuid PRIMARY KEY DEFAULT uuidv7(),
  district_id uuid NOT NULL REFERENCES ref.district(district_id),
  unit_type text NOT NULL CHECK (unit_type IN ('panchayat','municipality','corporation','ward','other')),
  name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT local_admin_unit_uk UNIQUE (district_id, unit_type, name)
);
CREATE TABLE IF NOT EXISTS ref.village (
  village_id uuid PRIMARY KEY DEFAULT uuidv7(),
  taluk_id uuid NOT NULL REFERENCES ref.taluk(taluk_id),
  local_admin_unit_id uuid REFERENCES ref.local_admin_unit(local_admin_unit_id),
  name text NOT NULL, source_name text, office_mobile text, office_phone text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT village_taluk_name_uk UNIQUE (taluk_id, name)
);
CREATE TABLE IF NOT EXISTS ref.department (
  department_id uuid PRIMARY KEY DEFAULT uuidv7(),
  code text NOT NULL UNIQUE, name text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ref.resource_category (
  resource_category_id uuid PRIMARY KEY DEFAULT uuidv7(),
  parent_id uuid REFERENCES ref.resource_category(resource_category_id),
  code text NOT NULL UNIQUE, name text NOT NULL,
  asset_kind text NOT NULL CHECK (asset_kind IN ('vehicle','equipment','boat','personnel','consumable','facility_capability','other')),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ref.incident_category (
  incident_category_id uuid PRIMARY KEY DEFAULT uuidv7(), parent_id uuid REFERENCES ref.incident_category(incident_category_id),
  code text NOT NULL UNIQUE, name text NOT NULL, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ref.role (
  role_id uuid PRIMARY KEY DEFAULT uuidv7(), code text NOT NULL UNIQUE, name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ref.permission (
  permission_id uuid PRIMARY KEY DEFAULT uuidv7(), code text NOT NULL UNIQUE, name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ref.role_permission (
  role_id uuid NOT NULL REFERENCES ref.role(role_id), permission_id uuid NOT NULL REFERENCES ref.permission(permission_id),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS iam.user_account (
  user_id uuid PRIMARY KEY DEFAULT uuidv7(), external_subject text UNIQUE, display_name text NOT NULL,
  email citext UNIQUE, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS iam.user_role (
  user_id uuid NOT NULL REFERENCES iam.user_account(user_id), role_id uuid NOT NULL REFERENCES ref.role(role_id),
  valid_from timestamptz NOT NULL DEFAULT now(), valid_until timestamptz,
  PRIMARY KEY (user_id, role_id, valid_from), CHECK (valid_until IS NULL OR valid_until > valid_from)
);
CREATE TABLE IF NOT EXISTS iam.user_department (
  user_id uuid NOT NULL REFERENCES iam.user_account(user_id), department_id uuid NOT NULL REFERENCES ref.department(department_id),
  valid_from timestamptz NOT NULL DEFAULT now(), valid_until timestamptz,
  PRIMARY KEY (user_id, department_id, valid_from), CHECK (valid_until IS NULL OR valid_until > valid_from)
);

CREATE TABLE IF NOT EXISTS core.location (
  location_id uuid PRIMARY KEY DEFAULT uuidv7(), address_text text, village_id uuid REFERENCES ref.village(village_id),
  geog geography(Point, 4326), coordinate_accuracy_m numeric(10,2) CHECK (coordinate_accuracy_m IS NULL OR coordinate_accuracy_m >= 0),
  source_latitude numeric(10,7), source_longitude numeric(10,7),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_latitude IS NULL OR source_latitude BETWEEN -90 AND 90),
  CHECK (source_longitude IS NULL OR source_longitude BETWEEN -180 AND 180),
  CHECK (geog IS NULL OR ST_SRID(geog::geometry) = 4326)
);
CREATE TABLE IF NOT EXISTS core.organization (
  organization_id uuid PRIMARY KEY DEFAULT uuidv7(), department_id uuid REFERENCES ref.department(department_id),
  name text NOT NULL, organization_type text NOT NULL, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_name_uk UNIQUE (department_id, name)
);
CREATE TABLE IF NOT EXISTS core.facility (
  facility_id uuid PRIMARY KEY DEFAULT uuidv7(), organization_id uuid REFERENCES core.organization(organization_id),
  location_id uuid REFERENCES core.location(location_id), facility_type text NOT NULL,
  name text NOT NULL, source_identifier text, phone_text text, operational_status text NOT NULL DEFAULT 'active'
    CHECK (operational_status IN ('active','inactive','temporary','closed','unknown')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT facility_source_identifier_uk UNIQUE (organization_id, source_identifier)
);
CREATE TABLE IF NOT EXISTS core.fire_station (
  facility_id uuid PRIMARY KEY REFERENCES core.facility(facility_id), source_station_id text NOT NULL UNIQUE,
  reported_operational_vehicle_count integer CHECK (reported_operational_vehicle_count IS NULL OR reported_operational_vehicle_count >= 0)
);
CREATE TABLE IF NOT EXISTS core.police_station (
  facility_id uuid PRIMARY KEY REFERENCES core.facility(facility_id), source_station_id text NOT NULL UNIQUE, station_type text NOT NULL
);
CREATE TABLE IF NOT EXISTS core.hospital (
  facility_id uuid PRIMARY KEY REFERENCES core.facility(facility_id), source_hospital_id text NOT NULL UNIQUE,
  emergency_beds_source_text text, ambulance_source_text text, available_24_7_source_text text
);
CREATE TABLE IF NOT EXISTS core.facility_contact (
  facility_contact_id uuid PRIMARY KEY DEFAULT uuidv7(), facility_id uuid NOT NULL REFERENCES core.facility(facility_id),
  contact_type text NOT NULL CHECK (contact_type IN ('phone','mobile','email','other')), value_text text NOT NULL, is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS taluk_district_ix ON ref.taluk(district_id);
CREATE INDEX IF NOT EXISTS village_taluk_ix ON ref.village(taluk_id);
CREATE INDEX IF NOT EXISTS village_local_admin_unit_ix ON ref.village(local_admin_unit_id);
CREATE INDEX IF NOT EXISTS core_location_geog_gix ON core.location USING gist(geog);
CREATE INDEX IF NOT EXISTS facility_organization_ix ON core.facility(organization_id);
CREATE INDEX IF NOT EXISTS facility_location_ix ON core.facility(location_id);
CREATE INDEX IF NOT EXISTS facility_contact_facility_ix ON core.facility_contact(facility_id);

CREATE OR REPLACE TRIGGER district_set_updated_at BEFORE UPDATE ON ref.district FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER taluk_set_updated_at BEFORE UPDATE ON ref.taluk FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER village_set_updated_at BEFORE UPDATE ON ref.village FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER department_set_updated_at BEFORE UPDATE ON ref.department FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER local_admin_unit_set_updated_at BEFORE UPDATE ON ref.local_admin_unit FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER resource_category_set_updated_at BEFORE UPDATE ON ref.resource_category FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER incident_category_set_updated_at BEFORE UPDATE ON ref.incident_category FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER role_set_updated_at BEFORE UPDATE ON ref.role FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER permission_set_updated_at BEFORE UPDATE ON ref.permission FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER location_set_updated_at BEFORE UPDATE ON core.location FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER organization_set_updated_at BEFORE UPDATE ON core.organization FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER facility_set_updated_at BEFORE UPDATE ON core.facility FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER facility_contact_set_updated_at BEFORE UPDATE ON core.facility_contact FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
CREATE OR REPLACE TRIGGER user_account_set_updated_at BEFORE UPDATE ON iam.user_account FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();

INSERT INTO ingest.schema_migration (version, checksum)
VALUES ('0002_reference_identity_core', NULL)
ON CONFLICT (version) DO NOTHING;

COMMIT;
