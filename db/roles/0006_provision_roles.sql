-- Cluster administrator only; review existing memberships before execution.
-- No login identities, credentials, memberships, or ownership changes here.
BEGIN;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['resqksd_owner','resqksd_importer','resqksd_app','resqksd_sensitive_reader'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      RAISE EXCEPTION 'Role % already exists; review it manually', role_name;
    END IF;
    EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', role_name);
  END LOOP;
END $$;
COMMIT;
