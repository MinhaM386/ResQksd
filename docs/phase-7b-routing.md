# Phase 7B: local road routing

The frontend sends a facility ID and an authorized incident ID (or a manually
selected destination) to the NestJS API. The API resolves database locations
using the existing incident visibility rules and sends coordinates only to the
local OSRM server. `OSRM_URL` defaults to `http://127.0.0.1:5001` and accepts
only a loopback HTTP origin. The server is published on `127.0.0.1:5001` by
the separate `compose.osrm.yml`; it does not expose PostgreSQL. Map tiles are
still requested from the configured tile provider as described in the map
guide; the routing API does not send incident coordinates to that provider.

The authenticated `POST /api/v1/routing/route` accepts `{facilityId,
incidentId}` or `{facilityId,destination:{latitude,longitude}}`. It returns
distance in metres, duration in seconds, GeoJSON LineString geometry in
longitude/latitude order, snap distances, and limitations. `POST
/api/v1/routing/matrix` accepts `facilityIds` (1–20 unique IDs) and the same
destination alternatives, returning one distance and duration per facility;
unreachable matrix entries are null. The API uses a 1,000 m maximum snap
radius per point and a five-second timeout. No route or excessive snap returns
HTTP 422; an unavailable or invalid OSRM response returns HTTP 503. It never
substitutes a straight-line estimate.

## Dataset and resources

The prepared graph uses the official Project OSRM image, pinned by digest in
Compose, reporting `v26.11.0` on ARM64. The data was downloaded on 28 December
2026 from the [Geo2Day Kerala extract](https://geo2day.com/asia/india/kerala.html)
and [Karnataka extract](https://geo2day.com/asia/india/karnataka.html), derived
from © OpenStreetMap contributors under the [ODbL](https://www.openstreetmap.org/copyright).
Both responses had a 27 December 2026 Last-Modified header; their PBF files did
not contain a replication snapshot timestamp, so that header is not proof of the
exact OSM snapshot time. The most recent object timestamps observed were
26 December 2026. Source SHA-256 values:

- Kerala: `07d92a45c9302ef20cda7bafbf2571d31eacd9093d157167d2352f87034fd47a`
- Karnataka: `1af36e8d49801bee71e62f2805abf760ce8d9ffb0ef10417e43fe2e49e64424f`
- Merged regional extract: `1e22f115bdcc4bf01ddabee9a306ba5d241626d84eafec289de0abb27000f776`

The container still listens on port 5000 internally; only host port 5001 is
published. macOS AirPlay can therefore keep using port 5000. The two state extracts were clipped to longitude 74.6–76.0 and latitude
11.9–13.2 with Osmium's `complete_ways` strategy and merged. This includes
Kasaragod and nearby areas on both sides of the Karnataka boundary, but routes
near the clip edge may be incomplete. The merged extract has no missing way
nodes; a separate check of its nine turn-restriction relations found no missing
members. Other relation types do have incomplete members. Road data, access
restrictions and coverage are not independently verified; do not treat this
graph as an operationally certified network.

On the 8 GB M1 test Mac, Docker Desktop was allocated about 3.8 GiB. The
clipped PBF is about 23 MiB, generated OSRM files about 131 MiB, all retained
source and generated data about 484 MiB, and the image about 392 MiB.
OSRM extraction reported a peak of about 523 MiB; the running container used
about 93 MiB when checked. These are observations, not maximum requirements.
The ignored `data/osrm/` directory contains the downloads and graph.

## Start and stop

From the repository root, with Docker Desktop running and the prepared graph
in place:

```sh
docker compose -f compose.osrm.yml -p resqksd-osrm up -d
docker compose -f compose.osrm.yml -p resqksd-osrm stop
```

Start the backend and frontend separately as described in the root README.
Stopping OSRM leaves its graph on disk. To check its dedicated container:
`docker compose -f compose.osrm.yml -p resqksd-osrm ps`.

On 30 December 2026, localhost port 5001 was verified with the real regional
graph. Route, matrix, boundary and snap-limit checks passed. A separate synthetic
database browser workflow compared two vehicle rankings with their road ETAs,
then checked the selected route's distance, duration and geometry against the
matrix result. The optional containerized synthetic routing sidecar was also
verified through the synthetic backend's loopback interface. No main-database
records were changed.

## Preparing or updating the graph

Download fresh state extracts into a new, empty staging directory. Record the
provider's timestamp and checksums, then use Osmium to clip each extract with
`osmium extract -b 74.6,11.9,76.0,13.2 -s complete_ways`, merge the outputs
with `osmium merge`, and run `osmium check-refs`. Check turn-restriction
relations separately with `osmium tags-filter ... r/type=restriction` and
`osmium check-refs -r`. Investigate missing references and changes in coverage
before use. Avoid overwriting the active graph while OSRM is running.

With the merged file named `kasaragod.osm.pbf` in that staging directory,
mount it as `/data` in the pinned Compose image and run these commands in order:

```sh
osrm-extract -t 4 -p /opt/car.lua /data/kasaragod.osm.pbf
osrm-partition -t 4 /data/kasaragod.osrm
osrm-customize -t 4 /data/kasaragod.osrm
```

For example, run each command with `docker run --rm --network none --memory
3g -v "$PWD/data/osrm:/data" IMAGE ...`, substituting the pinned image from
`compose.osrm.yml` and a suitable staging path. Verify route and matrix results
including boundary and snap cases before stopping the service and replacing
the data directory; retain the previous graph as a rollback backup. `node
backend/test/osrm-smoke.cjs` checks synthetic sample coordinates against the
local service.

## Manual review

Open District map, select a facility and an authorized incident, or choose a
manual destination by clicking the map. Calculate, inspect the displayed route
and estimates, then clear or recalculate. Stop OSRM to verify the unavailable
message and restart it to verify recovery. Test map selection in the incident
form without submitting records to the main database.

OSRM's standard driving estimates do not automatically account for current
traffic, floods, landslides, road closures or emergency-vehicle privileges. They
are not dispatch recommendations or a substitute for field verification.
