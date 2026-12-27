# Architecture

`src/main.ts` configures versioning, validated DTOs, strict CORS, security
headers, error envelopes, JSON logging and OpenAPI. `AppModule` composes the
database, authentication and reference controllers. A bounded node-postgres
pool runs parameterized SQL against existing schemas; a connection checkout
checks its actual PostgreSQL identity and rejects superuser, BYPASSRLS,
application-schema ownership or access to restricted staging/boat schemas.

This approach preserves native PostGIS geography operators, schema-qualified
queries and the existing migration-owned database without ORM introspection or
automatic DDL. The trade-off is more handwritten SQL, explicit DTO mapping and
manual migration maintenance. The database backend role is not an application
user role. Migration 0007 adds two IAM tables and role seeds; it is deliberately
not applied by application startup.

The API returns `{data, meta?}` on success and `{error:{status,message}}` on
errors. Failed internal operations do not expose stack traces or SQL details.
Health and readiness are separated; readiness checks the migration's IAM tables
and required role seeds. Nearness uses `ST_DWithin` on WGS84 geography and GiST
indexes, with meters and longitude/X, latitude/Y; it is straight-line distance,
not a road route. Quarantined points have null geography and are excluded.

There is no externally verified live availability or optimization implementation.
The review workflow should later use a separate, audited ingestion-review
service or approved sanitized views and adjudicated mappings. The ordinary
backend must not receive raw `ingest` or `secure.boat_party` access.

## Phase 5B implementation (migration 0008 pending approval)

The operations controller/service implements incident reporting, verification,
classification, transitions and escalation; explicit stock/unit availability;
DEOC-approved assignment, acceptance and field reports; relief status and
resource requests; and scoped dashboard summaries. Operational mutations and
their minimal, redacted audit records share a transaction. Citizens see their
own incidents; departments see incidents assigned to an active department
membership; DEOC/admin and District Collector have oversight views. Assignments
and resource updates require the relevant department membership, except for
DEOC/admin coordinators. `asset.unit_availability` records observed rather than
inferred status; missing records are unknown. User-entered coordinates are not
checked against an authoritative district boundary because none is configured.

Unit assignment uses partial unique indexes; stock assignment and availability
reports serialize through a transaction advisory lock per resource and check
the last explicitly reported quantity. These protections apply to this API's
writers; any other writer must honor the same stock locking contract. Released
units/stock require a new availability report before reassignment. Status and
assignment APIs do not implement routing, map tracking or automated optimization.

## Phase 5C communications

Operational changes and internal notification creation share a transaction. Authenticated SSE streams poll the current user's unread count and revalidate the session; clients fetch authorized notification records. Department message access is checked against active department membership, with oversight access for authorized roles. Audit reports expose only a limited set of columns. The common backend database role is not a per-user RLS identity, so API authorization is essential. No external messaging service is configured. Migration 0009 must be approved for the main database before this code is deployed.
