# Phase 7A: interactive map

The district map and incident location picker use React Leaflet, Leaflet,
Leaflet.markercluster and OpenStreetMap tiles. Existing role-scoped incident
and reference APIs supply the points. Missing geometries are not plotted;
in particular, the quarantined camp coordinate has no geometry. Incident
descriptions are not included in map popups or sent to the tile provider.
Name search is local to the loaded records. A tile provider can see the IP
address and requested map area, so consider that exposure when viewing or
selecting sensitive locations. This is not a navigation or routing service.

The default tile URL is `https://tile.openstreetmap.org/{z}/{x}/{y}.png` with
OpenStreetMap attribution. Set `VITE_MAP_TILE_URL` and
`VITE_MAP_ATTRIBUTION` together at frontend build or dev-server startup to
use an authorized provider with the required attribution. Review the tile
provider's privacy and usage terms before changing it. Tile failure displays
a notice; manual coordinates and device location remain available.

Facility reference lists are paginated until all records are loaded; the incident list
loads the first 100 records authorized for the signed-in user. Search matches
mapped facility names locally, including hidden categories; selecting a result
reveals its marker and clearing the search restores the previous view and layers. Source-reported
details are labeled as such, and operational availability is not inferred.

For manual review, start the local app using the root README. Sign in with an
existing main-database account and open District map. Check filters, cluster
expansion, popups, name search, zoom, pan, fit-to-district, attribution, and
the tile-unavailable message. In Incidents, click the map and confirm the
latitude and longitude change; also check manual entry and device location.
Use a narrow viewport or a phone for layout checks. Avoid submitting test
incidents to the main database. To test submission, use a separately managed
synthetic environment, without disturbing a teammate's running environment.
