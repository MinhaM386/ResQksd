# ResQksd CSV import pipeline

`scripts/import_data.py` imports only the exact CSV files found in `data/raw/`.
It reads them with Python's RFC-compatible CSV parser; it never edits a source
file. The required PostgreSQL migrations are `0001` through `0005`.

## Current source manifest

| Dataset | Actual file | Required headers | Current status |
| --- | --- | --- | --- |
| Taluks/villages | `kasaragod_taluk_villages.csv` | `taluk,village,mobile,phone` | imported |
| Fire stations | `fire_stations_updated.csv` | `id,station_name,location,latitude,longitude,operational_vehicle_count,tel_number,phone_number` | imported |
| Fire vehicles | `fire_station_vehicles.csv` | `id,fire_station_id,vehicle_type,registration_number,make,model,condition` | imported |
| Hospitals | `kasaragod_hospitals.csv` | documented in importer | imported |
| Police stations | `kasaragod_police_stations_updated.csv` | documented in importer | imported |
| Camps | `kasaragod_monsoon_camps.csv` | documented in importer | imported |
| Rescue boats | `Recue-Boat-Details .csv` | documented in importer | normalized PII goes to `secure.boat_party`; raw rows remain in restricted `ingest` |
| Fire resources | `fire_and_rescue_resource_inventory.csv` | `resource_name,source_location,quantity` | not supplied; reported as missing optional source |
| Police resources | `police_department_resource_inventory.csv` | `resource_name,source_location,quantity` | not supplied; reported as missing optional source |

"Imported" describes the pipeline mapping, not a claim that this database has
been loaded. The importer validates the complete header tuple before any
normalised transformation. A bad-header file and every raw row are still staged
for review.

## Safety and mapping rules

1. A batch, file SHA-256, header JSON, original relative path, original row
   number and raw row JSON are recorded in `ingest.*` first.
2. Stable source identifiers drive upserts: station IDs, vehicle IDs,
   hospital/police IDs, camp serials, and boat serials. A resource row uses its
   stable staged source-row UUID. Re-runs update the same logical record rather
   than append a duplicate.
3. Foreign keys are exact source-ID links only. Camp villages use exact name
   equality only when it produces one village; no fuzzy or approximate matching
   occurs. Ambiguous/unmatched values remain in raw provenance and the review
   queue.
4. Camp `Y` is treated as latitude and `X` as longitude, confirmed by their
   Kerala-like value ranges. A valid WGS84 point is created only when global and
   Kasaragod-envelope checks pass. The out-of-envelope camp remains staged and
   its raw coordinates are retained, but receives no map point.
5. Textual beds, availability, ownership, units, capacity, toilet and access
   values are retained in source-text columns. Only unambiguous numbers are
   additionally parsed. The `2hall` capacity and unknowns are review items, not
   zeros.
6. Boats are stored without invented coordinates or police-station mapping.
   Their owner/proprietor data is in an RLS-enabled table and must never be
   returned by public APIs.

Full original boat records also reside in `ingest.source_row.raw_data`; treat
the entire ingestion schema, import reports and raw files as sensitive. The
security migration `0006` and restricted role setup are applied locally. Review
issues have one identity per source
row, code and field (NULL fields compare equal); repeat batches link to the same
issue rather than creating duplicate issues. Resolved issues remain resolved on
re-import and must be reopened explicitly if policy requires it. Invalid or
partially missing coordinates are flagged and invalid components are NULL in
normalized columns; globally valid coordinates outside the review envelope
remain as source coordinates but do not create a map point.

## Output and validation

On successful commit, the importer writes `reports/import-summary.json` with
source row counts, normalised record counts, review items, and absent optional
sources. Run `db/validation/validate_import.sql` with `psql` after import for
counts, missing values, duplicate analysis, foreign-key checks, geometry checks,
and two PostGIS nearby-resource smoke tests.

## Local import results

The real import ran using `resqksd_import_login`. All seven source files and
564 logical rows are staged; all rows have provenance links. Four batches were
created: initial load, status correction, boat review-queue update, and a final
idempotency run. The last two runs held source rows, entities and 248 review
issues constant. `validation_status` is `valid` or `review_required`; issue
resolution needs explicit review. Batch status `review_required` reflects open
items and the two absent optional inventory files, not transaction failure.

The local summary and validation outputs are protected under `.backups/`.
Do not publish raw ingestion data, boat-party data, or reports without review.
See `docs/phase-4-completion-report.md` for counts and backend limitations.
