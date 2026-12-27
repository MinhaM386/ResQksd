\set ON_ERROR_STOP on
-- Run only after role provisioning and migration 0006 in an isolated test database.
DO $$
BEGIN
  IF has_schema_privilege('resqksd_app','ingest','USAGE') OR has_table_privilege('resqksd_app','ingest.source_row','SELECT') OR
     has_schema_privilege('resqksd_app','secure','USAGE') OR has_table_privilege('resqksd_app','secure.boat_party','SELECT') THEN
    RAISE EXCEPTION 'Application role has sensitive access';
  END IF;
  IF NOT has_schema_privilege('resqksd_importer','ingest','USAGE') OR NOT has_table_privilege('resqksd_importer','ingest.source_row','INSERT') OR
     NOT has_table_privilege('resqksd_importer','secure.boat_party','UPDATE') THEN
    RAISE EXCEPTION 'Importer lacks required access';
  END IF;
  IF NOT has_schema_privilege('resqksd_sensitive_reader','secure','USAGE') OR NOT has_table_privilege('resqksd_sensitive_reader','secure.boat_party','SELECT') OR
     has_table_privilege('resqksd_sensitive_reader','secure.boat_party','UPDATE') OR has_schema_privilege('resqksd_sensitive_reader','ingest','USAGE') THEN
    RAISE EXCEPTION 'Sensitive reader grants are incorrect';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('resqksd_app','resqksd_importer','resqksd_sensitive_reader') AND (rolsuper OR rolbypassrls OR rolcanlogin)) THEN
    RAISE EXCEPTION 'Unsafe role attributes';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='secure.boat_party'::regclass AND relrowsecurity AND relforcerowsecurity) THEN
    RAISE EXCEPTION 'RLS is not enforced';
  END IF;
END $$;
SELECT policyname, roles, cmd FROM pg_policies WHERE schemaname='secure' AND tablename='boat_party' ORDER BY policyname;
