BEGIN;

-- Fail rather than silently merge pre-existing review issues.
CREATE UNIQUE INDEX import_issue_identity_uk ON ingest.import_issue
  (source_row_id, code, field_name) NULLS NOT DISTINCT;

REVOKE ALL ON SCHEMA ingest, secure FROM PUBLIC, resqksd_app, resqksd_sensitive_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA ingest, secure FROM PUBLIC, resqksd_app, resqksd_sensitive_reader;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA ingest, secure FROM PUBLIC, resqksd_app, resqksd_sensitive_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ingest, secure FROM PUBLIC, resqksd_app, resqksd_sensitive_reader;

GRANT USAGE ON SCHEMA ingest, secure TO resqksd_importer;
GRANT SELECT, INSERT, UPDATE ON ingest.import_batch, ingest.source_file, ingest.source_row,
  ingest.import_issue, ingest.entity_source, ingest.import_batch_source_file TO resqksd_importer;
GRANT USAGE ON SCHEMA ref, core, asset, relief TO resqksd_importer;
GRANT SELECT, INSERT, UPDATE ON ref.district, ref.taluk, ref.village, ref.department, ref.resource_category,
  core.location, core.organization, core.facility, core.fire_station, core.police_station, core.hospital,
  asset.vehicle, asset.boat, asset.resource_definition, asset.resource_stock, relief.camp TO resqksd_importer;
GRANT SELECT, INSERT, UPDATE ON secure.boat_party TO resqksd_importer;
GRANT USAGE ON SCHEMA secure TO resqksd_sensitive_reader;
GRANT SELECT ON secure.boat_party TO resqksd_sensitive_reader;

ALTER TABLE secure.boat_party FORCE ROW LEVEL SECURITY;
CREATE POLICY boat_party_import_select ON secure.boat_party FOR SELECT TO resqksd_importer USING (true);
CREATE POLICY boat_party_import_insert ON secure.boat_party FOR INSERT TO resqksd_importer WITH CHECK (true);
CREATE POLICY boat_party_import_update ON secure.boat_party FOR UPDATE TO resqksd_importer USING (true) WITH CHECK (true);
CREATE POLICY boat_party_sensitive_select ON secure.boat_party FOR SELECT TO resqksd_sensitive_reader USING (true);

-- Current object owner creates future objects until ownership is separately planned.
ALTER DEFAULT PRIVILEGES IN SCHEMA ingest, secure REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA ingest, secure REVOKE ALL ON SEQUENCES FROM PUBLIC;
-- PostgreSQL's global default function EXECUTE grant cannot be removed per schema.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

INSERT INTO ingest.schema_migration(version, checksum)
VALUES ('0006_ingest_security_and_data_integrity', NULL);
COMMIT;
