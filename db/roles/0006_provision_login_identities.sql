-- Requires privilege roles. No passwords; set them with interactive psql \password.
-- Cluster-wide change: inspect names and memberships before applying.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('resqksd_import_login','resqksd_backend_login')) THEN
    RAISE EXCEPTION 'Proposed login already exists; review before continuing';
  END IF;
  CREATE ROLE resqksd_import_login LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  CREATE ROLE resqksd_backend_login LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
END $$;
GRANT resqksd_importer TO resqksd_import_login;
GRANT resqksd_app TO resqksd_backend_login;
COMMIT;
