# ResQksd implemented database schema

The schema is supplied as ordered PostgreSQL 19/PostGIS 3.7 migrations in
[`db/migrations`](../db/migrations). It is designed for the `resqksd` database
only. No migration seeds or imports operational data; raw CSV ingestion is a
separate, reviewable next step.

## Relationship reference

```mermaid
erDiagram
  ref_district ||--o{ ref_taluk : contains
  ref_taluk ||--o{ ref_village : contains
  ref_department ||--o{ core_organization : owns
  core_organization ||--o{ core_facility : operates
  core_location ||--o{ core_facility : locates
  core_facility ||--o| core_fire_station : subtype
  core_facility ||--o| core_police_station : subtype
  core_facility ||--o| core_hospital : subtype
  core_fire_station ||--o{ asset_vehicle : has
  core_facility ||--o{ asset_resource_stock : holds
  asset_resource_stock ||--o{ asset_resource_availability : reports
  core_facility ||--o| relief_camp : subtype
  incident_report ||--|| core_location : occurs_at
  incident_report ||--o{ response_dispatch : drives
  response_dispatch ||--o{ response_dispatch_assignment : includes
  response_dispatch_assignment ||--o{ response_track_point : tracks
  ingest_source_file ||--o{ ingest_source_row : contains
  ingest_source_row ||--o{ ingest_import_issue : flags
```

| Area | Tables | Important relationships / safeguards |
| --- | --- | --- |
| Master data | `ref.district`, `taluk`, `village`, `local_admin_unit`, `department`, categories, roles, permissions | District → taluk → village FKs; role permissions are many-to-many. |
| Identity | `iam.user_account`, `user_role`, `user_department` | Authentication subject is external; passwords are not stored. |
| Facilities | `core.location`, `organization`, `facility`, subtype tables, `facility_contact` | Facilities reuse a single optional location. Coordinates use `geography(Point,4326)`. |
| Resources | `asset.vehicle`, `boat`, `resource_definition`, `resource_stock`, `resource_availability` | Baseline stock is independent of time-stamped availability. A vehicle belongs to its fire station. |
| PII | `secure.boat_party` | RLS is enabled and no policy is granted by default. The backend must expose PII only through authorized private routes. |
| Relief | `relief.camp`, `camp_status_history` | Capacity, toilets, accessibility and source text can coexist without changing unknown values into zero/false. |
| Operations | `incident.*`, `response.*`, `comms.*` | Dispatch approval is explicit; each assignment references exactly one vehicle, boat, or stock item. |
| Provenance | `ingest.*` | SHA-256-file identity, raw JSON rows, validation issues, and entity-to-source links retain import traceability. |
| Audit | `audit.event` | Append-only trigger rejects UPDATE/DELETE. |

## Spatial design

The first local CSV population contains 231 facility locations, 230 with valid
geography points. One suspicious camp coordinate is retained only as source
coordinates and marked for review. See the Phase 4 completion report for current
table counts, data-quality issues and backend access limitations.

`core.location.geog` and `response.track_point.geog` are WGS 84 geography
points, protected by SRID checks and GiST indexes. Point construction must use
`ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography`: longitude is
X, latitude is Y. District boundaries are `geometry(MultiPolygon,4326)` for
containment/review work. Use `ST_DWithin` with metres for nearby-resource
queries.

## Migration and access conventions

All mutable operational tables have `created_at` and/or `updated_at`; the
`core.set_updated_at` trigger maintains the latter. Statuses are constrained
controlled values. UUIDv7 is the primary-key convention. Source IDs remain
separate unique fields, so external identifiers are not repurposed as primary
keys.

Apply the migration sequence only with the approved command set in
[`db/migrations/README.md`](../db/migrations/README.md), after confirming the
connection targets `resqksd`.

## Local security deployment

Migration `0006` and the separately reviewed role scripts are applied locally.
The 47 application tables and 11 application schemas are owned by the NOLOGIN
`resqksd_owner` role; database and extension ownership remain unchanged. The
importer and backend have separate restricted logins and memberships. No login
has been granted sensitive-reader membership; a separately authorized identity
must be provisioned if required.
Application logins must not inherit owner, importer, sensitive reader,
`pg_read_all_data`, superuser or BYPASSRLS privileges. The proposed application
role initially has no table access; grant narrowly scoped operations only after
an API authorization design is approved. `PUBLIC` retains database CONNECT;
authentication and explicit login-role membership must therefore be reviewed.

The importer has limited grants on its required tables and full staging access;
the sensitive reader has SELECT on `secure.boat_party` only. Complete raw boat
rows remain in restricted `ingest.source_row`; no application-facing views or
functions may expose ingest data, review messages, or unredacted audit records.
The migration enables FORCE RLS with explicit importer and reader policies;
superusers and BYPASSRLS roles still bypass RLS. The migration executor's global
default function EXECUTE privilege is revoked from PUBLIC, affecting future
functions in every schema for that creator. Default privileges are per creator:
repeat review and configure them for every future object-creating role. Existing
unrelated grants and inherited roles must be audited separately before rollout.
