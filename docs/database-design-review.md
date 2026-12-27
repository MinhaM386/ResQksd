# ResQksd database design review

**Scope:** phase 1 inspection and phase 2–5 design only.  No PostgreSQL objects,
source files, or existing application code were changed.  This is the design to
approve before migrations or imports are created.

## 1. Repository inspection

The repository is a frontend-only application:

| Area | Finding |
| --- | --- |
| Framework/language | React 19, TypeScript, Vite 8, Tailwind 4 |
| Application root | `frontend/`; UI entry point is `frontend/src/main.tsx` and the current demo is `frontend/src/App.tsx` |
| Backend/API | None present |
| Database configuration/migrations | None present |
| Existing data | Seven CSV files in `data/raw/` (currently untracked) |
| Existing UI data | Hard-coded illustrative records; the UI explicitly says it is not connected to emergency services |

There is consequently no existing database object or backend configuration to
modify or preserve.  The proposed database should be introduced as a new,
versioned backend component; the frontend should not connect to PostgreSQL
directly.

## 2. Proposed architecture

Use one `resqksd` PostgreSQL 19 database with PostGIS 3.7, organized into
schemas.  PostgreSQL roles and an API/service layer enforce access; schema names
are not an authorization boundary by themselves.

| Schema | Purpose |
| --- | --- |
| `ref` | Controlled reference/master data: administrative geography, departments, categories, roles and permissions |
| `core` | Reusable locations, organizations, facilities and contacts |
| `asset` | Vehicles, boats, equipment, stock baselines and availability snapshots |
| `incident` | Public reports, verification, incident lifecycle, media and status history |
| `response` | Recommendations, approvals, dispatches, assignments, tracking and field work |
| `relief` | Camps, facilities, capacity and occupancy history |
| `comms` | Alerts, preparedness content and notifications |
| `iam` | Application users and role/department memberships |
| `audit` | Append-only audit events |
| `ingest` | Immutable source-file, row, validation and import provenance |
| `secure` | Boat owner/proprietor PII, isolated behind row-level security and private API routes |

All operational primary keys are `uuid`, generated with PostgreSQL 19's native
`uuidv7()` (or `gen_random_uuid()` only if the deployed build does not expose
`uuidv7()`).  Human/source identifiers such as `FS001`, `PS001`, and raw serial
numbers are stored separately as source identifiers, never used as application
keys.  Timestamps use `timestamptz`; editable business rows also have
`created_at`, `updated_at`, and, where appropriate, `created_by`/`updated_by`.

## 3. Entity relationship diagram

```mermaid
erDiagram
  DISTRICT ||--o{ TALUK : contains
  TALUK ||--o{ VILLAGE : contains
  LOCAL_ADMIN_UNIT ||--o{ VILLAGE : administers
  DEPARTMENT ||--o{ ORGANIZATION : owns
  ORGANIZATION ||--o{ FACILITY : operates
  LOCATION ||--o{ FACILITY : locates
  FIRE_STATION ||--|| FACILITY : extends
  POLICE_STATION ||--|| FACILITY : extends
  HOSPITAL ||--|| FACILITY : extends
  FIRE_STATION ||--o{ VEHICLE : has
  FACILITY ||--o{ RESOURCE_STOCK : holds
  RESOURCE_DEFINITION ||--o{ RESOURCE_STOCK : describes
  RESOURCE_STOCK ||--o{ RESOURCE_AVAILABILITY : reports
  RELIEF_CAMP ||--|| FACILITY : extends
  RELIEF_CAMP ||--o{ CAMP_STATUS_HISTORY : has
  INCIDENT ||--|| LOCATION : occurs_at
  INCIDENT ||--o{ INCIDENT_STATUS_HISTORY : changes
  INCIDENT ||--o{ RESOURCE_RECOMMENDATION : receives
  RESOURCE_RECOMMENDATION ||--o{ DISPATCH : approved_as
  DISPATCH ||--o{ DISPATCH_ASSIGNMENT : assigns
  DISPATCH_ASSIGNMENT ||--o{ TRACK_POINT : tracks
  INCIDENT ||--o{ FIELD_REPORT : receives
  IMPORT_FILE ||--o{ SOURCE_ROW : contains
  SOURCE_ROW ||--o{ IMPORT_ISSUE : raises
```

## 4. Logical table definitions

The following are the proposed tables and material columns.  Every foreign key
is indexed unless a covering/composite index below already starts with it.

### Reference and geography

| Table | Key columns | Constraints / purpose |
| --- | --- | --- |
| `ref.district` | `district_id uuid PK`, `name text`, `state_name text`, `boundary geometry(MultiPolygon,4326)` | `UNIQUE (name, state_name)`; district boundary is optional until an authoritative boundary is supplied |
| `ref.taluk` | `taluk_id uuid PK`, `district_id FK`, `name text`, `source_name text` | `UNIQUE (district_id, name)`; retain source spelling (`Kasargod`) independently of a reviewed canonical name |
| `ref.local_admin_unit` | `local_admin_unit_id uuid PK`, `district_id FK`, `unit_type`, `name text` | `unit_type` lookup: panchayat, municipality, corporation, ward, other |
| `ref.village` | `village_id uuid PK`, `taluk_id FK NOT NULL`, `local_admin_unit_id FK`, `name text`, `source_name text`, `office_mobile text`, `office_phone text` | `UNIQUE (taluk_id, name)`; phone fields are text, preserving leading zeroes/formats |
| `ref.department` | `department_id uuid PK`, `code text`, `name text` | `UNIQUE(code)`; seed Fire & Rescue, Police, Health, DEOC, District Administration |
| `ref.resource_category` | `resource_category_id uuid PK`, `parent_id self FK`, `code`, `name`, `asset_kind` | Supports vehicle, equipment, boat, personnel, consumable and facility capability |
| `ref.incident_category` | `incident_category_id uuid PK`, `code`, `name`, `parent_id self FK` | Hazard taxonomy, not free text |
| `ref.role`, `ref.permission`, `ref.role_permission` | UUID keys, `code`, `name` | Many-to-many permission model; use lookup rows rather than a proliferating status enum |

### Core facilities and identity

| Table | Key columns | Constraints / purpose |
| --- | --- | --- |
| `core.location` | `location_id uuid PK`, `address_text text`, `village_id FK`, `geog geography(Point,4326)`, `coordinate_accuracy_m numeric`, `source_latitude numeric`, `source_longitude numeric` | `geog` nullable for text-only locations. Store raw supplied coordinate values and create point with **X=longitude, Y=latitude**. |
| `core.organization` | `organization_id uuid PK`, `department_id FK`, `name text`, `organization_type`, `active boolean` | Does not duplicate department columns into assets |
| `core.facility` | `facility_id uuid PK`, `organization_id FK`, `location_id FK`, `facility_type`, `name text`, `source_identifier text`, `phone_text text`, `operational_status` | `UNIQUE (organization_id, source_identifier)` when source identifier exists |
| `core.fire_station` | `facility_id uuid PK/FK`, `source_station_id text UNIQUE`, `reported_operational_vehicle_count integer` | Extension of facility |
| `core.police_station` | `facility_id uuid PK/FK`, `source_station_id text UNIQUE`, `station_type text` | Extension of facility |
| `core.hospital` | `facility_id uuid PK/FK`, `source_hospital_id text UNIQUE`, `emergency_beds_source_text text`, `ambulance_source_text text`, `available_24_7_source_text text` | Do not derive an emergency-bed integer from ambiguous prose. Structured verified capacities can later be added as `core.facility_capacity`. |
| `core.facility_contact` | `facility_contact_id uuid PK`, `facility_id FK`, `contact_type`, `value_text`, `is_primary` | One supplied multi-number phone string may be preserved as one source contact before verified parsing |

### Assets and relief

| Table | Key columns | Constraints / purpose |
| --- | --- | --- |
| `asset.vehicle` | `vehicle_id uuid PK`, `home_facility_id FK`, `source_vehicle_id text`, `registration_number text`, `vehicle_type text`, `make text`, `model text`, `condition_status` | `UNIQUE(registration_number)` and `UNIQUE(source_vehicle_id)`; `condition_status` is a controlled lookup |
| `asset.boat` | `boat_id uuid PK`, `home_facility_id FK NULL`, `police_station_id FK NULL`, `boat_type text`, `propulsion_source_text text`, `ownership_type`, `max_capacity integer`, `source_serial text` | No coordinate is invented. The police-station relation is only set after an explicit reviewed mapping; otherwise retain raw limit text. |
| `secure.boat_party` | `boat_party_id uuid PK`, `boat_id FK`, `party_role`, `name text`, `address text`, `phone text` | Owner/proprietor PII; access only to authorized operational roles via RLS/private service methods |
| `asset.resource_definition` | `resource_definition_id uuid PK`, `resource_category_id FK`, `name text`, `default_unit_code text` | Canonical catalog; source item label can be retained at stock level |
| `asset.resource_stock` | `resource_stock_id uuid PK`, `facility_id FK`, `resource_definition_id FK`, `baseline_quantity numeric(14,3)`, `unit_code text`, `quantity_source_text text`, `as_of timestamptz` | `baseline_quantity >= 0`; the raw `330 Liter`/`2550 Meter` remains in `quantity_source_text` even when parsed quantity/unit are known. |
| `asset.resource_availability` | `availability_id uuid PK`, `resource_stock_id FK`, `available_quantity`, `deployed_quantity`, `damaged_quantity`, `unavailable_quantity`, `reported_at` | Each amount `>= 0`; baseline stock remains untouched. A constraint prevents total allocated states exceeding a verified baseline when baseline is known. |
| `relief.camp` | `camp_id uuid PK`, `facility_id FK`, `source_serial text UNIQUE`, `camp_type_source_text text`, `ownership_source_text text`, `capacity_source_text text`, `capacity_people integer NULL`, `toilets_source_text text`, `toilet_count integer NULL`, `disabled_friendly_source_text text` | Source text is always retained; numeric/boolean fields are filled only by unambiguous parsing or human review. |
| `relief.camp_status_history` | `camp_status_history_id uuid PK`, `camp_id FK`, `status`, `occupancy_people`, `recorded_at`, `recorded_by FK` | `occupancy_people >= 0`; capacity comparison only when capacity is known |

### Incident, response, communications and access

| Table | Key columns | Constraints / purpose |
| --- | --- | --- |
| `iam.user_account` | `user_id uuid PK`, `external_subject text`, `display_name text`, `email citext`, `active` | No password hash unless local authentication is chosen; preferably authenticate through an approved identity provider |
| `iam.user_role`, `iam.user_department` | User and role/department FKs | Separate memberships, effective dated where needed |
| `incident.report` | `incident_id uuid PK`, `reporter_user_id FK NULL`, `category_id FK`, `location_id FK`, `description text`, `severity`, `verification_status`, `current_status`, `reported_at`, `verified_by FK NULL` | Citizen reports may be anonymous/pseudonymous per policy; verification is an explicit state transition |
| `incident.media` | `media_id uuid PK`, `incident_id FK`, `object_key text`, `media_type`, `sha256 bytea`, `captured_at` | Store media in private object storage, not PostgreSQL blobs; sanitize EXIF/access at API boundary |
| `incident.status_history` | `incident_status_history_id uuid PK`, `incident_id FK`, `from_status`, `to_status`, `changed_by FK`, `changed_at`, `note` | Append-only incident timeline |
| `response.resource_recommendation` | `recommendation_id uuid PK`, `incident_id FK`, `resource_definition_id FK`, `requested_quantity`, `unit_code`, `rationale`, `status`, `recommended_by FK` | Algorithm/manual recommendation is not authorization to dispatch |
| `response.dispatch` | `dispatch_id uuid PK`, `incident_id FK`, `department_id FK`, `approval_status`, `approved_by FK`, `approved_at`, `dispatched_at`, `closed_at` | Approval action is separately auditable |
| `response.dispatch_assignment` | `assignment_id uuid PK`, `dispatch_id FK`, `vehicle_id FK NULL`, `boat_id FK NULL`, `resource_stock_id FK NULL`, `quantity`, `assignment_status` | Check exactly one assigned asset/stock target per row; status prevents double deployment |
| `response.track_point` | `track_point_id uuid PK`, `assignment_id FK`, `recorded_at`, `geog geography(Point,4326)`, `accuracy_m numeric`, `speed_kph numeric` | Immutable/partitioned time series; tracking collection requires policy and retention controls |
| `response.field_report` | `field_report_id uuid PK`, `incident_id FK`, `dispatch_id FK NULL`, `author_id FK`, `location_id FK NULL`, `body text`, `reported_at` | Situation reports |
| `response.additional_resource_request` | `request_id uuid PK`, `incident_id FK`, `requested_by FK`, `resource_definition_id FK`, `quantity`, `status`, `needed_by` | Field escalation workflow |
| `comms.alert` | `alert_id uuid PK`, `district_id FK`, `alert_type`, `severity`, `body`, `valid_from`, `valid_until`, `status` | Publication and expiry are explicit |
| `comms.notification` | `notification_id uuid PK`, `user_id FK`, `channel`, `payload jsonb`, `sent_at`, `read_at`, `status` | Delivery log, not the canonical operational record |
| `audit.event` | `audit_event_id uuid PK`, `occurred_at`, `actor_user_id FK`, `action`, `entity_type`, `entity_id`, `before_data jsonb`, `after_data jsonb`, `request_id`, `ip inet` | Append-only, trigger/service generated; redact sensitive values |

### Ingestion and provenance

| Table | Key columns | Constraints / purpose |
| --- | --- | --- |
| `ingest.import_batch` | `import_batch_id uuid PK`, `started_at`, `completed_at`, `actor_user_id`, `status`, `tool_version` | One controlled run |
| `ingest.source_file` | `source_file_id uuid PK`, `import_batch_id FK`, `original_path text`, `sha256 bytea`, `encoding`, `header jsonb`, `row_count`, `received_at` | File fingerprint and schema snapshot |
| `ingest.source_row` | `source_row_id uuid PK`, `source_file_id FK`, `row_number integer`, `raw_data jsonb`, `row_hash bytea`, `validation_status` | `UNIQUE(source_file_id, row_number)`; raw data is retained exactly as parsed, including uncertain values |
| `ingest.import_issue` | `issue_id uuid PK`, `source_row_id FK`, `field_name`, `severity`, `code`, `message`, `resolved_at`, `resolved_by` | Review queue, never an implicit correction |
| `ingest.entity_source` | `entity_source_id uuid PK`, `source_row_id FK`, `entity_type`, `entity_id uuid`, `mapping_version` | Trace every created operational row to its original source row; entity reference is validated by the importing procedure and audit test |

## 5. Constraints, indexes, and PostGIS strategy

1. Enable `postgis`; use `citext` only if email case-insensitivity is wanted.
   Do not enable extensions or create objects until this design is approved.
2. Add B-tree indexes to all FKs plus operational filters, notably:
   `incident.report (current_status, severity, reported_at DESC)`,
   `response.dispatch (incident_id, approval_status)`,
   `asset.vehicle (home_facility_id, condition_status)`,
   `relief.camp_status_history (camp_id, recorded_at DESC)`, and
   `audit.event (entity_type, entity_id, occurred_at DESC)`.
3. Add partial indexes for active/open work, for example active incidents and
   open dispatches.  Do not index every low-selectivity status column alone.
4. Add GiST indexes on `core.location.geog` and `response.track_point.geog`.
   A location is created with
   `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography`; this fixes
   the required X/Y order.  Use `ST_DWithin(location.geog, :point, :meters)`
   for nearby facilities/resources and `ORDER BY geog <-> :point` only where
   the selected PostGIS/operator behavior is verified for the chosen type.
5. Validate latitude `[-90,90]`, longitude `[-180,180]`, and SRID 4326 at the
   staging-to-core boundary.  A district-boundary check is a review warning,
   not a coordinate rewrite.  Store text-only locations without a point.
6. Partition `response.track_point` by month before production GPS volume is
   enabled.  Apply a retention schedule approved by district policy.
7. Use lookup tables for mutable workflow/status vocabularies; use a small
   PostgreSQL enum only for genuinely stable technical values if desired.

## 6. Dataset mapping and import rules

| Source file (rows) | Destination | Rules |
| --- | --- | --- |
| `kasaragod_taluk_villages.csv` (129) | `ref.district`, `ref.taluk`, `ref.village`, `core.facility_contact` only if the number is explicitly an office contact | Preserve `Kasargod` source spelling. Create village-to-taluk links directly because the source states the relationship. |
| `fire_stations_updated.csv` (5) | Fire department/organization, `core.location`, `core.facility`, `core.fire_station`, facility contacts | Geographic points are valid and use longitude as X. Keep reported operational vehicle count as a source/reported field, not inventory truth. |
| `fire_station_vehicles.csv` (19) | `asset.vehicle` | Map `fire_station_id` to the imported fire-station source identifier. Keep blank model blank. |
| `kasaragod_police_stations_updated.csv` (21) | Police department/organization, `core.location`, `core.facility`, `core.police_station` | Keep source phone text; later split into contacts only after auditable parsing. |
| `kasaragod_hospitals.csv` (19) | Health organization/facilities, `core.location`, `core.hospital` | Preserve `emergency_beds`, ambulance and 24/7 values verbatim in source-text fields. No unknown emergency capacity becomes zero. |
| `kasaragod_monsoon_camps.csv` (186) | `core.location`, `core.facility`, `relief.camp` | Map a village FK only for an approved crosswalk. Keep camp type, ownership, capacity, toilet and accessibility source strings. Parse only indisputable numeric values. |
| `Recue-Boat-Details .csv` (185) | `asset.boat`, `secure.boat_party` | Deliberate source filename typo is retained in provenance. Do not expose names, addresses or contacts publicly. Keep raw police-limit text unless an approved station mapping resolves it. |

Every source file is first loaded into `ingest.source_file/source_row` in one
transaction.  Transformations create review issues and an entity-source link;
they never update or delete the staged source values.

## 7. Data-quality report

There are 564 CSV records total and no exact duplicate complete rows.  The
following are observations, not source corrections.

| Dataset | Observations |
| --- | --- |
| Taluk/villages | 4 taluk labels, 129 unique village names. `mobile` is blank in 2 rows; `phone` blank in 10. Repeated phone/mobile values are expected shared office contacts. |
| Fire stations | All 5 coordinates are numeric and in the Kasaragod envelope. `phone_number` is blank for 1 station. Reported versus asset-file counts differ: FS001 reports 7 but has 8 vehicles (7 Fit); FS004 reports 2 but has 3 vehicles (2 Fit). |
| Fire vehicles | All 19 vehicle IDs/registrations are unique and station IDs map to the five source stations. One model is blank (`FR015`, unfit water lorry). |
| Police stations | 21 unique stations with valid coordinate pairs. Station types are Police, Traffic and Coastal. |
| Hospitals | 19 unique hospitals with valid coordinate pairs. All `available_24_7` values are `Yes`; ambulance is `Yes` (14) or `Yes (108 / Hospital)` (5). Emergency-bed text has 15 distinct formats including 3 `Unlisted` values; it must remain text. Two hospitals share the same address string (Wintouch and Janardan), which is not enough evidence to merge them. |
| Monsoon camps | 186 rows; 181 camp-name values; no exact duplicates. Ownership is blank in 24 rows and mixes `Government`, `Aided`/`aided`, named secretaries and other labels. Capacity is blank in 3 rows and includes `2hall`; toilets mixes `Yes` and counts with 3 blanks; disabled-friendly is blank in 10 rows. Type has two blank/newline values. Serial 186 has coordinates `22.52948738, 74.9792159`, far outside the district envelope and must be quarantined for review. Two coordinate pairs are shared by different camp labels (serials 83/84 and 149/150); retain both records pending confirmation. |
| Camps ↔ village master | 130 camp rows match a village name after case/punctuation normalization; 56 do not. This is insufficient for an automatic FK for the latter group. Examples include SouthTrikaripur, Padne, Peelikode, Ballal, Edanad and KodlaMogar; create a reviewed alias/crosswalk workflow. |
| Rescue boats | 185 unique source serials, no coordinates. One boat type is blank; 7 police-limit values are blank. Owner name is blank in 3 rows, owner contact in 23, proprietor name in 21, and proprietor contact in 35. Categories have spacing/spelling variants (`Mechanised`/`Mechanized`, motorized variants); preserve source text and normalize only through a separately reviewed mapping. All but one record say Private; raw owner/proprietor PII requires restricted handling. |

## 8. Recommended implementation/import order

1. Approve this design, the status vocabulary, PII retention/access policy,
   authoritative Kasaragod boundary, and a backend/API authentication choice.
2. Create a new migration-managed database project.  First migration enables
   PostGIS and creates `ingest`, `ref`, `core`, IAM/audit basics, keys,
   constraints, indexes and role/RLS policies.  No `DROP`, `TRUNCATE`, or
   overwrite operations belong in these migrations.
3. Build an idempotent staging importer that records file SHA-256, headers,
   row JSON, row number and validation results.  Dry-run it against copies of
   the seven files and produce a review report.
4. Import district/taluks/villages, then departments/organizations and the
   fire, police and hospital facilities.
5. Import fire vehicles after their stations.  Reconcile reported station
   totals with vehicle fitness as a business review, not an import failure.
6. Import camps after a reviewed village-alias table exists.  Quarantine serial
   186 and source rows with invalid/missing structured values; do not discard
   their raw records.
7. Import boats last into the restricted path, with a reviewed police-station
   mapping and RLS tests before any API endpoint is enabled.
8. Add incident/dispatch/GPS/field-operation workflows only after the identity,
   audit, authorization and facility/resource foundations are tested.  Then
   connect the frontend through authenticated APIs using least-privilege views.

## 9. Approval decisions needed before implementation

1. Confirm UUIDv7 as the application key convention.
2. Approve the PII policy for boat-owner/proprietor data: authorized roles,
   retention, export restrictions and audit requirements.
3. Supply or approve an authoritative district boundary and the meanings of
   camp `Type` codes `a`, `b`, `c`, `d`.
4. Approve a village alias/crosswalk steward for the 56 unmatched camp labels.
5. Decide whether the initial backend uses an external identity provider or
   local credentials, and provide the approved deployment/secrets approach.
