# Migration 0006 local deployment record

Status: deployed locally. Migration 0006, role provisioning, the scoped
ownership transfer and importer/backend login roles are applied; local and
loopback authentication now use SCRAM-SHA-256. CSV data has not been imported.

## Observed local environment

The target is PostgreSQL 19.0 Homebrew, database `resqksd`, at
`127.0.0.1:5432`, data directory `/opt/homebrew/var/postgresql@19`. The database
owner `nihalnaushad` remains a superuser; application objects have a separate owner.
The prior HBA file used `trust` on local sockets and loopback IPv4/IPv6. These
rules now use SCRAM-SHA-256, and the previous replication trust rules now
reject replication. Successful administrator, importer and backend connections
and rejection of missing and incorrect passwords were verified. Replication
requires a separately reviewed configuration. Scheduled local-client and
pgAdmin compatibility remain to be verified with their operators.

## Deployed roles and ownership

Four NOLOGIN, NOSUPERUSER, NOBYPASSRLS privilege roles were created using
`db/roles/0006_provision_roles.sql`. That script refuses existing role names.
Ownership is assigned to `resqksd_owner` (NOLOGIN), controlled by a
migration administrator using explicit `SET ROLE`; importer and backend logins
must not be members of the owner role. Ownership transfer is separate from
migration 0006: `db/roles/0006_transfer_application_ownership.sql` enumerates
47 application tables, the 11 application schemas and two trigger functions;
it checks current ownership and excludes extension-owned tables. It leaves the
database and extension ownership unchanged. It passed an isolated test after
0006, including access verification. The NOLOGIN owner has no login membership;
the existing superuser remains the migration administrator.

Distinct LOGIN identities `resqksd_import_login` and
`resqksd_backend_login`, each NOSUPERUSER, NOBYPASSRLS, NOCREATEDB,
NOCREATEROLE, NOREPLICATION, and no ownership have been created. They have
only `resqksd_importer` and `resqksd_app`, respectively. Assign `resqksd_sensitive_reader` only to a
separately authorized login, never to the ordinary backend; identity and access
scope need an operator decision. No credentials or login identities are in
the existing SQL. Existing migration 0006 grants importer only specified
staging and operational tables and reader SELECT on `secure.boat_party`;
application table access is intentionally absent pending an API authorization
design. Existing UUID tables need no sequence grant; future sequences require
specific per-use grants. Review CONNECT grants and indirect membership,
`pg_read_all_data`, function EXECUTE and views before enabling logins.

The migration forces RLS on boat-party data, with importer and sensitive-reader
policies. Superusers/BYPASSRLS bypass even forced RLS. Complete source rows
also exist in restricted `ingest`, and must not reach public views, logs or audit
payloads. Grant no access to `ingest` or `secure` to the ordinary backend.

`ALTER DEFAULT PRIVILEGES` affects the executing creator only; migration 0006
also revokes PUBLIC EXECUTE on *all future functions* created by its executor,
not only sensitive schemas. If ownership/creator changes later, repeat the
default-privilege setup for each approved creating role and test it. Do not
assume ownership transfer moves default ACLs. Explicitly review extension
functions and application grants to avoid outages.

## Authentication and password rotation

Treat the previously exposed credential as compromised; the review cannot
establish whether it is reused. Without placing secrets in command arguments,
logs, source control, shell history or chat, an administrator should rotate it
interactively using `psql`'s `\password` command, and provision independent
credentials for each approved login the same way. The administrator and two
login passwords were set interactively. Separate per-identity password files in
`.credentials/` are mode 0600 and ignored by Git; `.env` selects only the
importer file without embedding a password. The temporary combined file was
removed after verifying all three separate files. Because the files currently
belong to the same local operating-system account, stronger process isolation
requires distinct OS identities or an approved secret manager. Configure backend
connections separately using the backend identity and its own password file.
Do not use the superuser for imports.

For future changes, retain a known working administrative session, create and
test the new SCRAM credentials, back up `pg_hba.conf` securely and document a
local recovery path. Replace broad `trust` entries, including replication, with
appropriately scoped `scram-sha-256` rules; use narrow user/database/address
matches and a deliberate administrative recovery rule. Review ordering and
parsed errors via `pg_hba_file_rules`, reload using an approved administrator,
then verify new connections and expected failures in a separate session before
closing the recovery session. This is a cluster-wide change affecting other
local clients; inventory those clients first. Future HBA edits or reloads need
explicit approval and a tested recovery procedure.

## Executed sequence and future checklist

1. Recheck target identity, existing roles, memberships, ACLs, default ACLs,
   duplicate issue keys, five ledger entries, and the verified backup.
2. Provision the privilege roles, apply migration 0006 as existing owner, apply
   the separately tested ownership-transfer script, then provision the two
   login identities with `db/roles/0006_provision_login_identities.sql`.
   Confirm these names do not exist before starting; stop if they do.
3. Approve the scripts, login names/memberships, credential handling,
   authentication changes and their sequence; address `trust` before using
   privilege roles as a security boundary.
4. Execute each script using matching Homebrew `psql` with `ON_ERROR_STOP=1`,
   then verify six ledger entries and run the access-control verification.
   Set passwords only by manual interactive `\password`; configure restricted
   login identities only via an approved, credential-safe process.
5. Perform positive and negative checks as non-superuser logins; any temporary
   test writes must be contained in transactions rolled back before commit.
   Verify importer privileges without running the importer, then confirm zero
   staged source rows and batches. Do not use the current superuser to validate
   RLS as if it were a normal user.

An isolated temporary cluster test verified SCRAM on a local Unix socket and
loopback IPv4 and IPv6 with test-only random credentials: correct user and
administrator passwords worked, missing and wrong passwords failed, and local
and loopback replication reject rules parsed. It did not test pgAdmin,
scheduled local clients or production cutover.
The deployed configuration uses local socket and loopback IPv4/IPv6 rules scoped to
`scram-sha-256`, with replication rejected until an explicit requirement is
identified; no remote listening is introduced. The candidate HBA rule order
was tested in isolation and applied locally. Inspect the HBA file and recovery
procedure before future reloads. The observed server had no active replication connections
or slots, but that does not establish that no scheduled consumer exists.

## Backups and recovery

The fresh pre-deployment custom archive is in the Git-ignored `.backups/`
directory, mode 0600, and was inspected with `pg_restore --list`; this checks
archive readability, not a full restore. The previous `.venv/resqksd-backups/`
archive remains untouched. `pg_dump` does not include cluster-level roles,
memberships, or role passwords. A pre-change global backup is separately stored
in `.backups/` with mode 0600; treat it as secret material because it may include
password verifiers. Restoration should first be rehearsed in a
separate cluster; no destructive restore on the main database is authorized.
Configuration backups are in `.backups/postgres-config-SabtPc6r/` with mode
0600 files. Recovery requires an operator with filesystem and PostgreSQL
administrator access; copying a backup or restoring a database changes production
and must be performed deliberately. Do not overwrite the sole working HBA backup.
