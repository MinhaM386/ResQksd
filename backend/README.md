# ResQksd backend

NestJS/TypeScript REST foundation for the existing PostgreSQL/PostGIS database.
The application uses explicit parameterized SQL via `pg`; it never runs schema
synchronization. Existing migrations and imported records are not modified.

## Setup

Node.js 20+ and npm are required. Install dependencies in this directory with
`npm ci`. Copy `.env.example` to a local, Git-ignored `.env` and set two distinct,
high-entropy JWT secrets using an approved secret manager. Set `PGPASSFILE` to
the protected backend-specific password file, e.g. the local
`.credentials/resqksd_backend_login.pgpass` absolute path. Do not put passwords
in `DATABASE_URL`. The database role must be `resqksd_backend_login`, must not
own application schemas or have superuser/BYPASSRLS privileges, and must not
have access to `ingest` or `secure`. The pool checks these properties at checkout.

The root `.env` is for the importer and must not be used as the backend config.
The local PostgreSQL password file is owned by the current macOS account; use
separate OS identities or a secret manager for deployment isolation. Use TLS
and an appropriate reverse proxy for non-local deployments; do not expose the
development server to the internet.

Migration `db/migrations/0007_backend_foundation.sql` must be applied by an
authorized migration administrator after production approval. It is not run by
the backend. Once applied, load the backend `.env` into your shell (avoid shell
tracing), then run:

```sh
npm run bootstrap-admin  # one-time interactive provisioning; no default password
npm run dev
```

`npm run build` and `npm start` run the compiled application. Defaults bind to
`127.0.0.1:3000`; Swagger is `http://127.0.0.1:3000/api/docs`. Liveness is
`/api/v1/health`; readiness is `/api/v1/health/ready` and checks the restricted
database identity, authentication tables and role seeds.

See [architecture](docs/architecture.md), [API](docs/api.md),
[authentication and database access](docs/security.md), and [testing](docs/testing.md).
The [frontend integration notes](docs/frontend-integration.md) describe implemented workflows and limitations. Migration 0008 is applied locally. Migration 0009 is also applied to the existing local database; other environments require their own reviewed migration deployment before running Phase 5C.
