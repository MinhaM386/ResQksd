-- Review and test before use. Requires migrations 0001–0006 and resqksd_owner.
-- Database ownership and extension-owned objects intentionally remain unchanged.
BEGIN;
DO $$
DECLARE
  expected text[] := ARRAY[
    'ingest.schema_migration','ingest.import_batch','ingest.source_file','ingest.source_row','ingest.import_issue','ingest.entity_source','ingest.import_batch_source_file',
    'ref.district','ref.taluk','ref.local_admin_unit','ref.village','ref.department','ref.resource_category','ref.incident_category','ref.role','ref.permission','ref.role_permission',
    'iam.user_account','iam.user_role','iam.user_department',
    'core.location','core.organization','core.facility','core.fire_station','core.police_station','core.hospital','core.facility_contact',
    'asset.vehicle','asset.boat','asset.resource_definition','asset.resource_stock','asset.resource_availability',
    'relief.camp','relief.camp_status_history','secure.boat_party',
    'incident.report','incident.media','incident.status_history',
    'response.resource_recommendation','response.dispatch','response.dispatch_assignment','response.track_point','response.field_report','response.additional_resource_request',
    'comms.alert','comms.notification','audit.event'];
  object_name text;
  schema_name text;
BEGIN
  FOREACH object_name IN ARRAY expected LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname || '.' || c.relname=object_name AND c.relkind IN ('r','p')
      AND pg_get_userbyid(c.relowner)=current_user
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')) THEN
      RAISE EXCEPTION 'Expected table absent, unexpected owner or extension member: %', object_name;
    END IF;
  END LOOP;
  FOREACH schema_name IN ARRAY ARRAY['ingest','ref','iam','core','asset','relief','secure','incident','response','comms','audit'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname=schema_name AND pg_get_userbyid(nspowner)=current_user) THEN
      RAISE EXCEPTION 'Schema missing or owner unexpected: %', schema_name;
    END IF;
  END LOOP;
  FOREACH object_name IN ARRAY expected LOOP
    EXECUTE format('ALTER TABLE %I.%I OWNER TO resqksd_owner', split_part(object_name,'.',1),split_part(object_name,'.',2));
  END LOOP;
  ALTER FUNCTION core.set_updated_at() OWNER TO resqksd_owner;
  ALTER FUNCTION audit.prevent_mutation() OWNER TO resqksd_owner;
  FOREACH schema_name IN ARRAY ARRAY['ingest','ref','iam','core','asset','relief','secure','incident','response','comms','audit'] LOOP
    EXECUTE format('ALTER SCHEMA %I OWNER TO resqksd_owner',schema_name);
  END LOOP;
END $$;
-- Default privileges are per creating role, not inherited with ownership.
ALTER DEFAULT PRIVILEGES FOR ROLE resqksd_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE resqksd_owner IN SCHEMA ingest, secure REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE resqksd_owner IN SCHEMA ingest, secure REVOKE ALL ON SEQUENCES FROM PUBLIC;
COMMIT;
