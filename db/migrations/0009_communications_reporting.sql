-- Phase 5C; isolated testing and explicit main-database approval required.
BEGIN;
CREATE TABLE comms.department_message (
  message_id uuid PRIMARY KEY DEFAULT uuidv7(),
  sender_user_id uuid NOT NULL REFERENCES iam.user_account(user_id),
  sender_department_id uuid NOT NULL REFERENCES ref.department(department_id),
  recipient_department_id uuid NOT NULL REFERENCES ref.department(department_id),
  body text NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(sender_department_id<>recipient_department_id)
);
ALTER TABLE comms.department_message OWNER TO resqksd_owner;
CREATE INDEX department_message_sender_ix ON comms.department_message(sender_department_id,created_at DESC);
CREATE INDEX department_message_recipient_ix ON comms.department_message(recipient_department_id,created_at DESC);
GRANT USAGE ON SCHEMA comms TO resqksd_app;
GRANT SELECT,INSERT,UPDATE ON comms.notification TO resqksd_app;
GRANT SELECT,INSERT ON comms.department_message TO resqksd_app;
GRANT UPDATE (capacity_people) ON relief.camp TO resqksd_app;
GRANT SELECT (audit_event_id,occurred_at,actor_user_id,action,entity_type,entity_id) ON audit.event TO resqksd_app;
INSERT INTO ingest.schema_migration(version,checksum) VALUES ('0009_communications_reporting',NULL);
COMMIT;
