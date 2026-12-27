# Phase 4 — database population and validation

The seven available source datasets were imported into local `resqksd` using the
restricted importer identity. The pre-import custom backup is
`.backups/resqksd-before-csv-import-20261226-214256.dump`; `pg_restore --list`
verified archive readability, but a full restore was not rehearsed. Original CSV
files were not modified. The two optional resource-inventory files were absent.

## Source-to-target counts

| Dataset | Source rows | Staged and linked | Target records |
| --- | ---: | ---: | --- |
| Taluk/village directory | 129 | 129 | 129 villages, 4 taluks, 1 district |
| Fire stations | 5 | 5 | 5 fire stations |
| Fire station vehicles | 19 | 19 | 19 vehicles |
| Hospitals | 19 | 19 | 19 hospitals |
| Police stations | 21 | 21 | 21 police stations |
| Relief/monsoon camps | 186 | 186 | 186 camps |
| Rescue boats | 185 | 185 | 185 boats, 370 owner/proprietor role rows |
| **Total** | **564** | **564** | All source records represented |

Raw files decoded as UTF-8 and matched their expected headers. No exact complete
duplicate rows were detected. Staged file hashes and each parsed raw row matched
the sources. Logical record numbers, not physical line numbers, are recorded;
quoted source fields may span lines. No source records were rejected or dropped.
`ingest.entity_source` contains 750 links because camp rows link to both a
facility and a camp; other subtype entities are traceable through their linked
facility. The raw rescue boat data remains sensitive and access-restricted.

## Table counts after four committed import runs

| Schema | Table counts |
| --- | --- |
| `asset` | `boat` 185; `vehicle` 19; `resource_availability`, `resource_definition`, `resource_stock` 0 each |
| `audit` | `event` 0 |
| `comms` | `alert`, `notification` 0 each |
| `core` | `facility` 231; `location` 231; `fire_station` 5; `hospital` 19; `organization` 4; `police_station` 21; `facility_contact` 0 |
| `iam` | `user_account`, `user_department`, `user_role` 0 each |
| `incident` | `media`, `report`, `status_history` 0 each |
| `ingest` | `entity_source` 750; `import_batch` 4; `import_batch_source_file` 28; `import_issue` 248; `schema_migration` 6; `source_file` 7; `source_row` 564 |
| `ref` | `department` 4; `district` 1; `taluk` 4; `village` 129; `incident_category`, `local_admin_unit`, `permission`, `resource_category`, `role`, `role_permission` 0 each |
| `relief` | `camp` 186; `camp_status_history` 0 |
| `response` | `additional_resource_request`, `dispatch`, `dispatch_assignment`, `field_report`, `resource_recommendation`, `track_point` 0 each |
| `secure` | `boat_party` 370 |

All 47 application tables were inspected. Four `review_required` batches and 28
batch-to-file links are expected import history, not duplicated source rows.
No duplicate source-row or issue keys were found. The final two runs retained
the same 564 source rows, 248 issues and normalized entity counts. Upsert counts
in the JSON reports describe records processed, not newly created records.
Re-import is idempotent with respect to row counts, not a no-op: existing
source-managed values and `updated_at` can be overwritten. Preserve or reconcile
manual corrections before running another import.

## Quality, spatial and security checks

`validate_import.sql` completed successfully; its protected output is
`.backups/phase4-validation-final.txt`. All PostgreSQL constraints were marked
validated; explicit checks found no orphan vehicles or villages. There are 230
valid SRID 4326 facility points and one quarantined camp coordinate outside the
review envelope. No point/source-coordinate mismatches or invalid geometries
were detected. Nearby-facility queries ran; no stock-nearby rows can exist
until resource inventories are supplied.

The 248 open issues concern 248 source rows: 61 camp-village mappings, one
outside-envelope camp coordinate, one non-numeric camp capacity, 178 unreviewed
boat police-limit mappings, and seven missing boat police limits. Counts can
overlap in future imports, so issue count is not generally a count of rejected
records. There are no automatically linked police stations for boats. Camp
capacity is unknown for four records; a numeric toilet count is unknown for 144.
Hospital bed descriptions remain text, not invented capacity numbers.

The backend login authenticated but was denied `ingest.source_row` and
`secure.boat_party`. Boat-party RLS is forced, with explicit importer and
sensitive-reader policies. The current backend role has no ordinary operational
table grants either. Personal fields were not printed during validation.

## Importer corrections and remaining work

The initial importer left processed source rows `pending`; it now marks them
`valid` or `review_required` based on open issues. It now creates review issues
for missing or unmapped boat police-limit text rather than silently leaving the
relationship unresolved. Both changes were retested in the isolated cluster
with synthetic data, repeat runs and controlled rollback before the real reruns.

Facility contacts are not yet normalized: `core.facility_contact` is empty;
fire station mobile values exist in restricted raw source rows but not in the
facility contact table. Do not grant the backend access to raw ingestion to
work around this. A reviewed contact migration/import enhancement and narrowly
scoped importer grant are needed before exposing those numbers. Boat owner and
proprietor data must never be surfaced through public APIs. Source recency and
operational availability are unverified; imported data is not a live dispatch
feed. No incident, user, role/permission seed, equipment inventory or live
availability records were fabricated.

## NestJS backend preparation — no implementation or grants made

| Module | Initial database relationships / query needs |
| --- | --- |
| Geography and facilities | `ref.district` → `ref.taluk` → `ref.village`; `core.facility` → `core.location`, plus fire/police/hospital subtypes. Nearby queries use `ST_DWithin` on `core.location.geog` in metres. Exclude null and unverified points. |
| Resources and dispatch | `asset.vehicle` → `core.fire_station`; resource definition/stock and availability; `response.dispatch` → `dispatch_assignment`. Inventory files and live availability are absent. |
| Relief | `relief.camp` → facility/location and optional village; `camp_status_history` is empty. Report unknown capacity and occupancy as unknown. |
| Incidents and field work | `incident.report`, status/media, response field reports and tracking are empty; implement authorization, workflow transitions and audit before operational use. |
| Identity and alerts | `iam.*`, `ref.role`/`permission`, `comms.*` are unpopulated; external authentication, roles and notification delivery are not configured. |

Backend access must be specified per operation and granted through narrowly
scoped tables/views or functions after API authorization and privacy review.
The backend login currently has no operational table grants; it must never get
direct access to `ingest` or `secure.boat_party`. Sensitive-reader access needs
a separate authorized identity. Existing source contacts and capacities should
not be treated as verified or live.

Phase 4 data population and validation are complete with the documented review
queue and limitations. Phase 5 backend development can begin as design and
implementation work; production emergency use is not ready until the review,
contact normalization, security grants, identity and live data gaps are resolved.
