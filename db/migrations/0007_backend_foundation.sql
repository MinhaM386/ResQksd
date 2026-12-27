-- Backend foundation. Apply only after isolated testing and production approval.
BEGIN;

CREATE TABLE iam.local_credential (
  user_id uuid PRIMARY KEY REFERENCES iam.user_account(user_id),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE iam.refresh_session (
  session_id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES iam.user_account(user_id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_session_user_ix ON iam.refresh_session(user_id);
CREATE TRIGGER local_credential_set_updated_at BEFORE UPDATE ON iam.local_credential
  FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
ALTER TABLE iam.local_credential OWNER TO resqksd_owner;
ALTER TABLE iam.refresh_session OWNER TO resqksd_owner;

INSERT INTO ref.role(code,name) VALUES
 ('CITIZEN','Citizen'),('DEOC_COORDINATOR','DEOC coordinator'),('DISTRICT_COLLECTOR','District Collector'),
 ('FIRE_RESCUE','Fire and Rescue personnel'),('POLICE','Police personnel'),('HEALTH','Medical and emergency services personnel'),
 ('LOCAL_AUTHORITY','Local authority personnel'),('ADMIN','Administrator')
ON CONFLICT (code) DO NOTHING;

GRANT USAGE ON SCHEMA ref,core,asset,relief,iam TO resqksd_app;
GRANT SELECT ON ref.district,ref.taluk,ref.village,ref.local_admin_unit,ref.role,
 core.facility,core.location,core.fire_station,core.police_station,core.hospital,
 asset.vehicle,relief.camp TO resqksd_app;
GRANT SELECT (boat_id,boat_type,propulsion_source_text,ownership_type,max_capacity,
 police_station_id,police_station_limit_source_text) ON asset.boat TO resqksd_app;
GRANT SELECT,INSERT ON iam.user_account,iam.user_role,iam.local_credential TO resqksd_app;
GRANT SELECT,INSERT,UPDATE ON iam.refresh_session TO resqksd_app;

INSERT INTO ingest.schema_migration(version,checksum) VALUES ('0007_backend_foundation',NULL);
COMMIT;
