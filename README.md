# ResQksd

ResQksd is a disaster-response coordination project for Kasaragod district, Kerala. It combines a PostgreSQL/PostGIS database, a NestJS API and an existing React/Vite interface for incident reporting, resource coordination and relief management.

**Current focus:** manual testing and feedback on the existing application. The system is a development implementation and is not yet ready for live emergency operations.

## Where the project stands

| Area | Status |
| --- | --- |
| Phase 4 — database and data import | Complete for the seven available datasets, with outstanding data-quality reviews. Two optional resource-inventory datasets were not available. |
| Database security and schema | Migrations `0001`–`0009` have been applied to the existing local `resqksd` database. The application uses a restricted database login; source ingestion and private boat-owner data are separated from it. |
| Phase 5 — backend and frontend | Incident, resource, assignment, relief, reporting, internal messaging and notification functionality has been implemented. The existing frontend is connected to the API. Manual testing and refinement remain. |
| GIS, routing and AI | An interactive OpenStreetMap view uses database locations and supports incident location selection and local OSRM road estimates. AI features have not been implemented. |

The migration and import status above describes the **existing local environment**, not a fresh clone. Migrations and imports are not run automatically by the application. Source information and operational availability can be incomplete or unverified; unknown values must not be treated as zero.

## What works today

- Account sign-in, citizen registration, role-based access and logout.
- Citizen incident reports; coordinator verification, classification, escalation and lifecycle updates.
- Resource inventory and reported availability, assignments, department acceptance and field progress.
- Relief camp status, occupancy and verified capacity.
- Role-scoped dashboards and reports, internal notifications, and interdepartmental messages.
- An interactive map of available facility and authorized incident coordinates from the database.

Notifications are internal to the application; emergency SMS and email are not configured. Routing estimates require the separate local OSRM service and do not reflect live hazards or traffic. The interface still lacks controls for camp resource requests and browsing field reports, although related API endpoints exist. Preparedness content, photo uploads, account recovery and email verification are not connected. See [map setup and privacy notes](docs/phase-7a-map.md), [local routing setup](docs/phase-7b-routing.md), and [frontend integration notes](backend/docs/frontend-integration.md).

## Run the existing local application

Prerequisites include Node.js 20+, npm, PostgreSQL with PostGIS, the applied migrations, and the existing backend configuration. For a new checkout, install dependencies with `npm ci` in both `backend/` and `frontend/`. Configure `backend/.env` using [backend/.env.example](backend/.env.example) and the [backend setup guide](backend/README.md); keep passwords in an appropriately protected credential file, never in the repository or database URL.

In separate terminals from the project root:

```sh
cd backend
npm run build
set -a
source .env
set +a
npm start
```

```sh
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

| Service | Local URL |
| --- | --- |
| Frontend | http://127.0.0.1:5173/ |
| Backend API | http://127.0.0.1:3000/api/v1 |
| Backend readiness | http://127.0.0.1:3000/api/v1/health/ready |
| Swagger API documentation | http://127.0.0.1:3000/api/docs |

Sign in with an existing administrator account. Tokens are kept in browser-tab memory, so a page reload requires signing in again. These development services are intended for local use, not direct exposure to the internet.

## Test safely

Use the separate synthetic environment for incident, assignment, availability, message and relief changes. The current local setup uses frontend port `35173`, backend port `35439` and an isolated PostgreSQL cluster on port `55439`; it is temporary and may need to be recreated if its files are removed. The [manual testing guide](docs/manual-testing-guide.md) has its startup instructions, account setup and page-by-page checklist. The [portable teammate setup](docs/teammate-testing-setup.md) has been tested with Docker on macOS ARM64; Windows testing is still required. Do not enter real personal information in synthetic tests or create test emergencies in the main database.

Automated checks include backend lint, typecheck, unit and isolated integration tests, a frontend build, and a synthetic browser workflow. Isolated test scripts require the dedicated test environment; see [backend testing](backend/docs/testing.md). Stock controls have not yet been covered by the browser workflow.

## Data and privacy

The original CSVs under `data/raw/`, generated review exports, `.env` files, local credentials and backups are intentionally Git-ignored. The source data includes sensitive fields, so a new clone does not include the datasets or a populated database. Obtain authorized local copies before running the importer. Never commit passwords, private boat-owner details or database backups.

Remaining data work includes review of camp coordinates and facilities, boat-to-police and camp-to-village mappings, contact normalization, and the two missing inventory datasets. Baseline inventory is not proof of current operational availability. Details are in the [data-quality baseline](docs/data-quality-baseline.md) and [Phase 4 report](docs/phase-4-completion-report.md).

## Project structure

```text
backend/       NestJS API, authentication, operations, communications and tests
frontend/      React/Vite application and browser test
db/            Ordered migrations, database roles and validation SQL
scripts/       CSV importer and local setup utilities
tests/         Isolated database and security test helpers
docs/          Database, import, deployment and manual testing documentation
requirements/  Python importer dependencies
```

Start with the [manual testing guide](docs/manual-testing-guide.md), [API inventory](backend/docs/api.md), [database schema](docs/database-schema.md) and [import pipeline](docs/import-pipeline.md). Older completion reports describe the project at the time they were written; use this status overview and the current API documentation for subsequent work.
