\set ON_ERROR_STOP on
\pset pager off

-- Source row counts, from the immutable ingestion staging area.
SELECT sf.original_path, sf.row_count AS declared_rows, count(sr.source_row_id) AS staged_rows
FROM ingest.source_file sf LEFT JOIN ingest.source_row sr USING (source_file_id)
GROUP BY sf.source_file_id, sf.original_path, sf.row_count ORDER BY sf.original_path;

-- Records created by each normalised area.
SELECT 'ref.village' AS table_name, count(*) FROM ref.village UNION ALL
SELECT 'core.facility', count(*) FROM core.facility UNION ALL
SELECT 'core.fire_station', count(*) FROM core.fire_station UNION ALL
SELECT 'core.police_station', count(*) FROM core.police_station UNION ALL
SELECT 'core.hospital', count(*) FROM core.hospital UNION ALL
SELECT 'asset.vehicle', count(*) FROM asset.vehicle UNION ALL
SELECT 'asset.boat', count(*) FROM asset.boat UNION ALL
SELECT 'relief.camp', count(*) FROM relief.camp UNION ALL
SELECT 'asset.resource_stock', count(*) FROM asset.resource_stock;

-- Validation/review queue and missing source values.
SELECT severity, code, count(*) FROM ingest.import_issue GROUP BY severity, code ORDER BY severity, code;
SELECT sf.original_path, key AS column_name, count(*) AS blank_values
FROM ingest.source_row sr JOIN ingest.source_file sf USING (source_file_id), LATERAL jsonb_each_text(sr.raw_data)
WHERE value IS NULL OR btrim(value) = '' GROUP BY sf.original_path, key ORDER BY sf.original_path, key;

-- Duplicate analysis: raw complete duplicate hashes, and duplicate spatial points retained for review.
SELECT sf.original_path, sr.row_hash, count(*) AS occurrences
FROM ingest.source_row sr JOIN ingest.source_file sf USING (source_file_id)
GROUP BY sf.original_path, sr.row_hash HAVING count(*) > 1 ORDER BY sf.original_path;
SELECT geog::geometry AS coordinate, count(*) AS facilities
FROM core.location WHERE geog IS NOT NULL GROUP BY geog::geometry HAVING count(*) > 1;

-- Foreign-key orphan validation (each query must return zero rows).
SELECT v.source_vehicle_id FROM asset.vehicle v LEFT JOIN core.fire_station fs ON fs.facility_id=v.home_facility_id WHERE fs.facility_id IS NULL;
SELECT c.source_serial FROM relief.camp c LEFT JOIN core.facility f ON f.facility_id=c.facility_id WHERE f.facility_id IS NULL;
SELECT b.source_serial FROM asset.boat b LEFT JOIN secure.boat_party p ON p.boat_id=b.boat_id GROUP BY b.source_serial HAVING count(p.boat_party_id) > 2;

-- Coordinate/SRID/geometry checks.
SELECT location_id, source_latitude, source_longitude FROM core.location
WHERE source_latitude NOT BETWEEN -90 AND 90 OR source_longitude NOT BETWEEN -180 AND 180;
SELECT location_id FROM core.location WHERE geog IS NOT NULL AND (NOT ST_IsValid(geog::geometry) OR ST_SRID(geog::geometry) <> 4326);
SELECT tp.track_point_id FROM response.track_point tp WHERE NOT ST_IsValid(tp.geog::geometry) OR ST_SRID(tp.geog::geometry) <> 4326;

-- Nearby-resource smoke tests: replace coordinates/radius only for an authorised operational query.
WITH origin AS (SELECT ST_SetSRID(ST_MakePoint(74.9869, 12.5045),4326)::geography AS geog)
SELECT f.name, f.facility_type, round(ST_Distance(l.geog, origin.geog)) AS metres
FROM core.facility f JOIN core.location l ON l.location_id=f.location_id CROSS JOIN origin
WHERE l.geog IS NOT NULL AND ST_DWithin(l.geog, origin.geog, 10000)
ORDER BY l.geog <-> origin.geog LIMIT 20;

WITH origin AS (SELECT ST_SetSRID(ST_MakePoint(74.9869, 12.5045),4326)::geography AS geog)
SELECT f.name, rs.quantity_source_text, round(ST_Distance(l.geog, origin.geog)) AS metres
FROM asset.resource_stock rs JOIN core.facility f ON f.facility_id=rs.facility_id
JOIN core.location l ON l.location_id=f.location_id CROSS JOIN origin
WHERE l.geog IS NOT NULL AND ST_DWithin(l.geog, origin.geog, 10000)
ORDER BY l.geog <-> origin.geog LIMIT 20;
