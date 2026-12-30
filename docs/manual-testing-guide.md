# Manual testing guide

Two local instances are available. The main instance uses the real imported data; use it for read-only exploration. The synthetic instance has its own PostgreSQL cluster, database and test data. Perform all incident, availability, dispatch, message and camp writes on the synthetic instance only. The test database already contains records from earlier automated tests.

| Instance | Frontend | Backend API | Swagger |
| --- | --- | --- | --- |
| Main | http://127.0.0.1:5173/ | http://127.0.0.1:3000/api/v1 | http://127.0.0.1:3000/api/docs |
| Synthetic | http://127.0.0.1:35173/ | http://127.0.0.1:35439/api/v1 | http://127.0.0.1:35439/api/docs |

For local road routing, start the OSRM service on `127.0.0.1:5001` using the
[routing guide](phase-7b-routing.md). Set `OSRM_URL=http://127.0.0.1:5001`
when starting either local backend. The automated synthetic browser workflow
uses the real graph for two synthetic vehicles; it requires the isolated test
backend and frontend ports above and refuses a non-synthetic database socket.

## Main login and startup

Use the administrator email and password you entered during administrator provisioning. Do not send them in chat. The sign-in screen does not have a mock role selector. Session tokens stay in the browser tab's memory; a refresh requires sign-in again. Sign out using the arrow at the bottom of the sidebar.

In separate terminal windows, from the project root:

```sh
cd backend
set -a
source .env
set +a
npm start
```

```sh
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort --bypass-lock
```

The Vite flag allows the main and synthetic instances to coexist. For a fresh build, run `npm run build` in `backend` before `npm start`. The backend configuration and its protected password file must already exist. Avoid shell tracing or printing environment values.

## Synthetic manual testing

The isolated cluster is under `/private/tmp/resqksd-integration.TYsTl8V4/pgdata`, uses port 55439 and the `resqksd_phase5c_test` database; it is not the main cluster on port 5432. Temporary files can be removed by the operating system, so this is a disposable local environment, not a backup. Do not place real personal information in it.

At the synthetic frontend, create a citizen account with an address ending in `@example.invalid` and choose a test-only password. To give that account administrator permissions **only in the isolated test database**, run from the project root:

```sh
node tests/promote_synthetic_admin.cjs
```

Enter the synthetic email when prompted. The helper validates the cluster data directory, socket and database before changing a role. Sign out and sign back into the synthetic frontend to pick up the administrator role. Do not send the password to anyone. As administrator, create department staff through `POST /api/v1/auth/staff` in synthetic Swagger, using the `Authorize` button with a token obtained from synthetic `POST /api/v1/auth/login`; never paste a main-system token into synthetic Swagger. Use test-only details and department IDs from `GET /api/v1/reference/departments`. Create separate synthetic citizen and department users to test authorization.

For later sessions, if the test cluster is stopped and the temporary directory still exists, start it with:

```sh
/opt/homebrew/opt/postgresql@19/bin/pg_ctl -D /private/tmp/resqksd-integration.TYsTl8V4/pgdata -l /private/tmp/resqksd-integration.TYsTl8V4/postgres.log start
```

Start the synthetic backend in a separate terminal, from the project root:

```sh
cd backend
export NODE_ENV=test HOST=127.0.0.1 PORT=35439
export DATABASE_URL='postgresql://resqksd_backend_login@localhost:55439/resqksd_phase5c_test?host=%2Fprivate%2Ftmp%2Fresqksd-integration.TYsTl8V4'
export PGPASSFILE=/private/tmp/resqksd-integration.TYsTl8V4/test.pgpass
export CORS_ORIGINS=http://127.0.0.1:35173
export JWT_ACCESS_SECRET="$(openssl rand -hex 32)"
export JWT_REFRESH_SECRET="$(openssl rand -hex 32)"
npm start
```

These new test-only secrets invalidate previous synthetic sessions on restart. The private test cluster uses its isolated test authentication; do not reuse its configuration for production. In another terminal, from the project root:

```sh
cd frontend
RESQKSD_DEV_BACKEND=http://127.0.0.1:35439 npm run dev -- --host 127.0.0.1 --port 35173 --strictPort --bypass-lock
```

## Checklist

- **Authentication:** Sign in and out, reject an incorrect password, reload the tab and confirm it returns to login. Check citizen registration on the synthetic instance.
- **Overview:** Check that each role sees permitted counts and that unknown values are not shown as zero.
- **Incidents:** As a synthetic citizen, submit a synthetic report with coordinates; check its details and history. As a coordinator/admin, verify, classify, activate, escalate where appropriate, resolve and close. Check invalid transitions and another citizen's access are rejected.
- **Resources:** Inspect units and stocks. On synthetic data, report availability only after verification; check unknown units remain unknown. Stock reports require all four quantities and a verified baseline.
- **Dispatches:** Assign an explicitly available synthetic unit or stock to a verified active incident. As department staff, accept, mark en route/on scene, add progress and release. Confirm a different department cannot act. Resolve only after active assignments are released.
- **District map:** Inspect actual point locations in each environment. This is a coordinate plot, not a basemap, route or navigation tool.
- **Relief camps:** Inspect known and unknown capacity and occupancy. On synthetic data, record status and verified capacity; confirm occupancy above capacity and capacity below known occupancy are rejected.
- **Notifications:** Trigger synthetic incident or assignment events, check the recipient's notification and mark it read. A different user should not be able to mark it read. Updates are internal only.
- **Communications:** With test staff in two departments, send a synthetic message and confirm visibility for the relevant departments; check citizen access is denied.
- **Reports:** Inspect incidents, deployments, resource stock and relief reports for authorized roles. Audit history is administrator-only and contains limited fields.
- **Preparedness:** Confirm the page explicitly says content is not connected.
- **Roles:** Check citizen, admin/coordinator, Collector and department staff have appropriate views and cannot perform actions outside their scope. The UI has no staff-management screen; use synthetic Swagger for setup.

The frontend does not yet provide camp resource requests or field-report browsing; some backend endpoints exist. Missing inventory datasets, unverified camp/boat mappings and unknown availability remain data limitations. Photo uploads, preparedness content, account recovery, email verification, GIS basemaps, route calculation and AI features are not implemented. Do not treat the local development servers as internet-facing production services.
