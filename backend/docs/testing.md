# Testing

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
`npm run test:integration` requires an already running isolated test cluster,
synthetic fixtures, migrations 0001–0007, the restricted backend login and
test-only environment secrets. Its safety guard refuses database names other
than the approved test names and a socket outside `/private/tmp/resqksd-integration.*`.
It creates synthetic citizen and staff accounts and must never target the main
database. `tests/isolated_import_smoke.py` creates synthetic facility fixtures.

The integration test covers registration, login, refresh reuse, logout,
role restrictions, invalid inputs, pagination, search, PostGIS nearby queries,
and absence of private boat-party data from ordinary API responses. The initial
administrator CLI was tested interactively in a separate empty synthetic
database. A production-like TLS/proxy setup, distributed throttling and real
client compatibility are not covered.

`npm run test:operations` requires isolated migrations through 0008 and synthetic
fixtures. It tests incident visibility, coordinator transitions, department
membership, unknown availability, simultaneous unit and stock assignment
conflicts, acceptance, field reports, closure, relief capacity and audit rows.
The database safety guard refuses non-test database names and sockets.
