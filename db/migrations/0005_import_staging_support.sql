BEGIN;

CREATE TABLE IF NOT EXISTS ingest.import_batch_source_file (
  import_batch_id uuid NOT NULL REFERENCES ingest.import_batch(import_batch_id),
  source_file_id uuid NOT NULL REFERENCES ingest.source_file(source_file_id),
  PRIMARY KEY (import_batch_id, source_file_id)
);
CREATE INDEX IF NOT EXISTS import_batch_source_file_file_ix ON ingest.import_batch_source_file(source_file_id);

INSERT INTO ingest.schema_migration (version, checksum)
VALUES ('0005_import_staging_support', NULL)
ON CONFLICT (version) DO NOTHING;

COMMIT;
