# Raw-data quality baseline

This is a pre-import observation report generated from the actual files in
`data/raw/`; it does not alter source values. The importer retains every row in
`ingest.source_row` and emits corresponding review issues.

| File | Parsed rows | Primary review points |
| --- | ---: | --- |
| `kasaragod_taluk_villages.csv` | 129 | 2 blank mobile values; 10 blank phone values. |
| `fire_stations_updated.csv` | 5 | One blank mobile/phone field; source reported vehicle total differs from the detailed vehicle data for FS001 and FS004. |
| `fire_station_vehicles.csv` | 19 | One blank model (`FR015`); no orphan source station IDs. |
| `kasaragod_hospitals.csv` | 19 | Emergency beds have descriptive values; do not coerce to zero. Two distinct hospitals share an address string. |
| `kasaragod_police_stations_updated.csv` | 21 | All supplied coordinates are numeric and in expected district range. |
| `kasaragod_monsoon_camps.csv` | 186 | 24 blank ownership values; 3 blank capacity values; `2hall` is non-numeric; mixed toilet values; 10 blank accessibility values; serial 186 is outside the Kasaragod coordinate envelope. |
| `Recue-Boat-Details .csv` | 185 | Private owner/proprietor fields have missing values and source spelling/spacing variants; seven blank police-limit values; no boat coordinates. |

The seven available files total **564 rows**. There are no exact duplicate full
rows within a source file. The importer deliberately retains duplicate-looking
camp and boat rows: repeated labels, addresses or coordinates alone are not
evidence that records should be merged.

There are no resource-inventory CSV files in `data/raw/` at this time. The
importer reports both expected inventory sources as absent rather than creating
resource rows from invented data.

Boat rows in ingestion staging contain personal information and must be treated
as restricted. The issue-identity index in migration 0006 prevents duplicate
logical issues rather than silently merging review history.

## Results after import

All 564 records across seven UTF-8 CSVs are staged and linked to at least one
normalized record. File hashes and every parsed raw row were compared to the
source with zero mismatches. Row numbers are logical CSV record numbers
(header is record 1), not physical line numbers when a quoted field spans lines.

There are 248 open review issues on 248 different source rows: 61 unresolved
camp-village matches, one camp outside the review coordinate envelope, one
non-numeric camp capacity, 178 unreviewed boat police-limit mappings, and seven
boats with no police-limit text. No boat police-station links are inferred.
There are 316 valid staged rows and 248 review-required rows. Missing fields
remain unknown: four camps have no numeric capacity and 144 have no numeric
toilet count (including source text such as `Yes`). All 19 hospital emergency
bed descriptions are preserved as text.

There are 230 valid SRID 4326 facility points and one camp without a point; no
coordinate or geometry mismatches were found. Of 186 camps, 125 have an exact,
unique village link and 61 require review. All 19 vehicles reference a fire
station; station counts FS001 and FS004 differ from asset counts because each
has one unfit vehicle.

The normalized `core.facility_contact` table remains empty. Fire-station landline
text is in `core.facility.phone_text`; separate mobile values remain in the
restricted original source rows, not in public facility contacts. This is a
backend-readiness limitation, not missing source provenance. Station phone
values for hospitals and police are stored as source strings, not verified
individual numbers.
