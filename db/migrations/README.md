# ResQksd migrations

Migration files are ordered, transactional PostgreSQL scripts. Apply them with a
role that can create extensions and schemas in the **`resqksd`** database. Do
not run them against `postgres`, a production database, or an unspecified
connection.

| Version | Purpose |
| --- | --- |
| `0001_extensions_and_foundation.sql` | PostGIS/extensions, schemas, utility functions and migration ledger |
| `0002_reference_identity_core.sql` | Geography, reference data, IAM, organizations, locations and facilities |
| `0003_assets_relief_ingest.sql` | Assets, relief camps, PII-protected boat parties, staging and provenance |
| `0004_incident_response_comms_audit.sql` | Incident, dispatch, field operations, alerts, notifications and audit |
| `0005_import_staging_support.sql` | Associates repeatable import batches with immutable source files |
| `0006_ingest_security_and_data_integrity.sql` | Proposed ingestion access controls, RLS and review-issue uniqueness; requires separately provisioned roles |
| `0007_backend_foundation.sql` | Backend credentials, refresh sessions, role seeds and limited application grants; applied locally |
| `0008_response_operations.sql` | Phase 5B availability, escalation, relief requests, assignment constraints and scoped grants; applied locally |
| `0009_communications_reporting.sql` | Proposed communications, reporting and camp capacity grants; tested in isolation, main approval required |

Each script uses `BEGIN`/`COMMIT` and uses additive `IF NOT EXISTS` forms where
PostgreSQL supports them. A migration runner must record a version in
`ingest.schema_migration` only after that script succeeds. Never edit an applied
migration: add the next numbered migration instead.

Before applying, review the active connection with `psql`'s `\conninfo` and
take the normal managed backup/snapshot for the target environment. The scripts
contain no `DROP`, `TRUNCATE`, database creation, or data deletion statements.
