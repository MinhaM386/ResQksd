# API reference

Base path `/api/v1`. Swagger UI is `/api/docs` and OpenAPI JSON is
`/api/docs-json`. Health endpoints are unauthenticated. Registration is public;
reference endpoints require a bearer access token and one recognized application
role. Staff provisioning requires `ADMIN`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health`, `/health/ready` | Liveness and database readiness |
| POST | `/auth/register` | Create citizen account |
| POST | `/auth/login` | Issue access and refresh tokens |
| POST | `/auth/refresh` | Rotate refresh session |
| POST | `/auth/logout` | Revoke refresh session and associated access token |
| GET | `/auth/me` | Current user ID and active application roles |
| POST | `/auth/staff` | Administrator-provisioned staff account |
| GET | `/reference/:kind` | Paginated resource list |
| GET | `/reference/:kind/:id` | Resource detail by UUID |
| GET | `/reference/facilities-nearby` | Facilities within radius, straight-line meters |

Reference `kind` values: `taluks`, `villages`, `administrative-areas`,
`fire-stations`, `police-stations`, `hospitals`, `relief-camps`, `fire-vehicles`,
`rescue-boats`, `facilities`. Lists accept `page` (1–1,000,000), `limit`
(1–100), `search`, `talukId`, and `villageId`. A filter only matches records
whose relationship is known; an unresolved mapping remains absent. Nearby
requires `latitude`, `longitude` and `radiusMeters` (1–50,000); optional `limit`
is 1–100. Geographic JSON coordinates use longitude then latitude.

Boats return no owner/proprietor names, addresses or phone numbers. Source
bed descriptions and fire-vehicle fitness are historical source information,
not verified live operational availability. Missing capacities remain null.

## Phase 5B operations (requires migration 0008)

| Method | Path | Authorization / function |
| --- | --- | --- |
| GET | `/incident-categories` | Authenticated category list |
| POST, GET | `/incidents` | Create report; paginated role-scoped list |
| GET | `/incidents/:id` | Reporter, oversight or assigned department |
| GET | `/incidents/:id/history` | Record-scoped incident status history |
| GET | `/incidents/:id/recommendations` | Read-only, role-scoped provisional resource recommendations; see [policy and limits](../../docs/phase-7c1-recommendations.md) |
| PATCH | `/incidents/:id/verification` | DEOC/admin verification |
| PATCH | `/incidents/:id/classification` | DEOC/admin category and severity |
| PATCH | `/incidents/:id/status` | DEOC/admin lifecycle transition |
| POST | `/incidents/:id/escalations` | DEOC/admin escalation |
| GET | `/escalations` | DEOC/admin/Collector oversight |
| GET | `/resources/stock`, `/resources/units` | Scoped inventory and reported availability; `page`, `limit`, `search`, `departmentId` |
| POST | `/resources/stock/:id/availability` | Report complete non-negative stock quantities |
| POST | `/resources/vehicles/:id/availability`, `/resources/boats/:id/availability` | Report explicit unit availability |
| POST | `/dispatches` | DEOC/admin approve one resource assignment |
| GET | `/assignments` | Department-scoped or oversight assignment list |
| POST | `/assignments/:id/accept`, `/assignments/:id/field-reports` | Department-scoped acceptance and field report |
| GET | `/assignments/:id/field-reports` | Department-scoped or oversight field progress |
| PATCH | `/assignments/:id/status` | Department-scoped response transition |
| GET, POST | `/relief-camps/:id/status` | Read status; DEOC/admin record occupancy |
| POST | `/relief-camps/:id/resource-requests` | DEOC/admin request an existing catalog resource |
| GET | `/dashboard` | Role-scoped counts and reported summaries |

An incident must be verified before activation, active before dispatch, and have
no active assignments before resolution. Transitions are explicitly constrained.
Dispatch requires an explicit available report; after release a new report is
required before reassignment. Unit partial unique indexes and per-resource
transaction advisory locks prevent conflicting API assignments. Stock snapshot
checks are conservative and are not a substitute for physical reconciliation.
Relief capacity/occupancy may be null. The local-authority role cannot update
camps until a reliable camp-to-authority assignment is modeled.

## Phase 5C (migration 0009 required)

All paths below are under `/api/v1` and require bearer authentication. Normal responses use the existing data envelope.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/reference/departments` | Department reference list |
| GET | `/notifications` | Current user's internal notifications |
| PATCH | `/notifications/:id/read` | Mark the current user's notification read |
| GET | `/notifications/stream` | Authenticated SSE unread count; authorization is rechecked every five seconds |
| GET, POST | `/communications/messages` | Department-scoped message list and send |
| GET | `/reports/incidents` | Role-scoped incident summary |
| GET | `/reports/deployments` | Staff-scoped assignment summary |
| GET | `/reports/resources` | Staff-scoped stock report |
| GET | `/reports/relief` | Staff relief status and capacity report |
| GET | `/reports/audit` | Administrator-only sanitized audit history |
| PATCH | `/relief-camps/:id/capacity` | Coordinator/admin verified capacity; cannot be less than the latest known occupancy |

The shared database identity has scoped table grants; record and department access are enforced by the backend, not by per-user PostgreSQL identities. Notifications are created transactionally with operational changes. SSE polls counts and does not transmit private source data. It is not an emergency delivery channel.
