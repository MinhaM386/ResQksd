# Migration 0009 deployment plan

Status: migrations 0001–0008 are applied to the main local database. Migration 0009 has passed a fresh isolated migration run and synthetic backend tests; it has not been applied to the main database. Explicit approval is required before deployment.

Migration 0009 adds `comms.department_message`, grants the existing restricted application role access to communications and selected audit columns, and allows updating verified camp capacity. Backend authorization enforces per-user notification access and active-department messaging; the shared database role does not provide per-user isolation. No source rows or operational records are inserted by the migration.

The fresh pre-deployment custom-format archive `.backups/resqksd-before-0009-20261227-122706.dump` was checked with `pg_restore --list`. A readable archive listing is not a full restore test. Preserve all prior backups; PostgreSQL global roles require separate backup and recovery procedures as described in the 0006 deployment plan. Recovery of a deployed database requires a separately approved restoration plan and must not overwrite existing data blindly.

After explicit approval, execute from the project root, with the existing protected password file:

```sh
PGPASSFILE="$PWD/.credentials/nihalnaushad.pgpass" /opt/homebrew/opt/postgresql@19/bin/psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U nihalnaushad -d resqksd -f db/migrations/0009_communications_reporting.sql
```

The migration is transactional and stops on error. Then verify the migration ledger, grants and unchanged imported records; restart the restricted backend with the Phase 5C build and verify authenticated endpoints without creating synthetic records in the main database. Use the isolated test environment for write and negative-access tests.
