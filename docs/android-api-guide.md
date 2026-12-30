# Android API integration guide

Use the synthetic base `http://10.0.2.2:3001/api/v1` from the standard Android
emulator, or `http://127.0.0.1:3001/api/v1` on a USB-connected phone after
`adb reverse tcp:3001 tcp:3001`. These are debug-only HTTP addresses; see
[setup](../ANDROID_SETUP.md). All examples and IDs below are fictional. Replace
IDs with values returned by your own synthetic server.

Normal JSON responses are wrapped as `{"data":...}`; list endpoints may add
`"meta"`. Errors use `{"error":{"status":400,"message":"..."}}`;
validation messages can be an array. `401` means missing/expired/invalid
credentials; `403` means an authenticated role or department is not allowed;
`404` can mean missing **or not visible**, so do not distinguish them to the
user. `400` covers invalid IDs, fields and parameters, `409` state/conflict,
`429` rate limiting, and `500` an unexpected server error. Routing may return
`422` for no route/snap and `503` for service failure. Below, these common
errors apply to every authenticated endpoint in addition to listed cases.
JSON bodies use `Content-Type: application/json`; send access tokens as
`Authorization: Bearer <accessToken>`. Do not print tokens or passwords.

**All roles** means CITIZEN, ADMIN, DEOC_COORDINATOR, DISTRICT_COLLECTOR,
FIRE_RESCUE, POLICE, HEALTH and LOCAL_AUTHORITY. **Responders** means ADMIN,
DEOC_COORDINATOR, FIRE_RESCUE, POLICE, HEALTH and LOCAL_AUTHORITY. **Staff**
also includes DISTRICT_COLLECTOR. Incident records are scoped to their reporter,
central oversight or assigned department; assignment records are scoped to the
department or central oversight. Role labels in the UI do not replace API
authorization.

## Identity and sessions

| Method and path | Auth/roles | Parameters or JSON body | Success example | Additional errors |
| --- | --- | --- | --- | --- |
| POST `/auth/register` | Public; creates CITIZEN | `{"email":"citizen@example.invalid","displayName":"Synthetic Citizen","password":"Synthetic-Only-Password-123"}`; email ≤254, display name 1–150 nonblank, password 12–256 | `201 {"data":{"id":"11111111-1111-4111-8111-111111111111"}}` | 400, 409 duplicate, 429 |
| POST `/auth/login` | Public | `{"email":"citizen@example.invalid","password":"Synthetic-Only-Password-123"}` | `200 {"data":{"accessToken":"<access>","refreshToken":"<refresh>"}}` | 400, 401, 429 |
| POST `/auth/refresh` | Refresh token, no bearer required | `{"refreshToken":"<refresh>"}` | `200 {"data":{"accessToken":"<new>","refreshToken":"<rotated>"}}` | 400, 401, 429 |
| POST `/auth/logout` | Refresh token, no bearer required | `{"refreshToken":"<refresh>"}` | `204` with no body | 400, 401 |
| GET `/auth/me` | Bearer; authenticated account | None | `200 {"data":{"id":"11111111-1111-4111-8111-111111111111","roles":["CITIZEN"]}}` | 401 |

Access tokens expire after 15 minutes; refresh tokens after seven days. Refresh
rotates and revokes the previous session. Serialize concurrent refreshes and
replace both tokens atomically; do not retry a non-idempotent submission blindly
after an ambiguous network failure. Logout revokes the corresponding session.
There is no profile-edit, password-reset or email-verification API. An admin can
provision staff through `POST /auth/staff`, but a citizen app must not offer that
as public registration.

## Incidents and tracking

| Method and path | Auth/roles | Parameters or JSON body | Success example | Additional errors |
| --- | --- | --- | --- | --- |
| GET `/incident-categories` | Bearer; all roles | None | `200 {"data":[{"id":"22222222-2222-4222-8222-222222222222","code":"FIRE","name":"Fire"}]}` | — |
| POST `/incidents` | Bearer; all roles | `{"categoryId":"22222222-2222-4222-8222-222222222222","description":"Synthetic smoke report","severity":"high","latitude":12.51,"longitude":75.01}`. Severity: low/moderate/high/critical; coordinates numeric and valid. Description 1–4000 nonblank. | `201 {"data":{"id":"33333333-3333-4333-8333-333333333333"}}` | 400 unknown category/validation |
| GET `/incidents` | Bearer; all roles, record-scoped | Optional `page` ≥1, `limit` 1–100 (default 25) | `200 {"data":[{"id":"33333333-3333-4333-8333-333333333333","severity":"high","verification_status":"unverified","current_status":"reported","location":{"type":"Point","coordinates":[75.01,12.51]}}],"meta":{"page":1,"limit":25}}` | 400 |
| GET `/incidents/:id` | Bearer; all roles, record-scoped | UUID path ID | `200 {"data":{"id":"33333333-3333-4333-8333-333333333333","description":"Synthetic smoke report","severity":"high","verification_status":"verified","current_status":"active","location":{"type":"Point","coordinates":[75.01,12.51]}}}` | 400, 404 |
| GET `/incidents/:id/history` | Bearer; all roles, record-scoped | UUID path ID | `200 {"data":[{"from_status":"reported","to_status":"active","changed_at":"2026-12-30T10:00:00.000Z"}]}` | 400, 404 |
| PATCH `/incidents/:id/verification` | Bearer; ADMIN or DEOC_COORDINATOR | `{"verificationStatus":"verified"}`; also `needs_information`, `rejected` | `200 {"data":{"id":"33333333-3333-4333-8333-333333333333","verificationStatus":"verified"}}` | 400, 404, 409 |
| PATCH `/incidents/:id/status` | Bearer; ADMIN or DEOC_COORDINATOR | `{"status":"active"}`; transitions are checked | `200 {"data":{"id":"33333333-3333-4333-8333-333333333333","status":"active"}}` | 400, 404, 409 |

The incident list is paginated without a total count; do not assume 25 is the
whole result. Coordinates in GeoJSON are **longitude, latitude**, while POST
uses separately named latitude and longitude. A citizen cannot verify or
activate reports. The admin web workflow additionally provides classification
and escalation; see Swagger and `backend/docs/api.md`.

## Facilities, relief and notifications

| Method and path | Auth/roles | Parameters | Success example | Additional errors |
| --- | --- | --- | --- | --- |
| GET `/reference/:kind` | Bearer; all roles | `kind`: `facilities`, `fire-stations`, `police-stations`, `hospitals`, `relief-camps`, `villages`, `taluks`, `departments`, `administrative-areas`, `fire-vehicles`, or `rescue-boats`; optional `page`, `limit`, `search`, `talukId`, `villageId` | `200 {"data":[{"id":"44444444-4444-4444-8444-444444444444","name":"Synthetic station","location":{"type":"Point","coordinates":[75.0,12.5]}}],"meta":{"page":1,"limit":25,"total":1}}` | 400, 404 unknown kind |
| GET `/reference/:kind/:id` | Bearer; all roles | Kind and UUID ID | `200 {"data":{"id":"44444444-4444-4444-8444-444444444444","name":"Synthetic station"}}` | 400, 404 |
| GET `/reference/facilities-nearby` | Bearer; all roles | Required `latitude`, `longitude`, `radiusMeters` 1–50000; optional `limit` 1–100 | `200 {"data":[{"id":"44444444-4444-4444-8444-444444444444","name":"Synthetic station","straight_line_metres":"250.0"}],"meta":{"distance":"straight-line metres; not road travel distance","radiusMeters":1000}}` | 400 |
| GET `/relief-camps/:id/status` | Bearer; all roles | Camp UUID from `reference/relief-camps` | `200 {"data":{"id":"55555555-5555-4555-8555-555555555555","capacity_people":20,"status":null,"occupancy_people":null,"recorded_at":null}}` | 400, 404 |
| GET `/notifications` | Bearer; all roles, own records | None; up to 100 | `200 {"data":[{"id":"66666666-6666-4666-8666-666666666666","payload":{"event":"incident.status","incidentId":"33333333-3333-4333-8333-333333333333"},"status":"sent","created_at":"2026-12-30T10:00:00.000Z","read_at":null}]}` | — |
| PATCH `/notifications/:id/read` | Bearer; all roles, own record | UUID path ID; no body required | `200 {"data":{"id":"66666666-6666-4666-8666-666666666666","read_at":"2026-12-30T10:01:00.000Z"}}` | 400, 404 |
| GET `/notifications/stream` | Bearer; all roles | `Accept: text/event-stream`; no query token | SSE `event: notification-count` then `data: {"unread":1}` | 401, disconnect on expired/revoked session |

Null coordinates, capacity, occupancy and availability mean **unknown**. The
nearby API is straight-line only. Use an HTTP client that can send the bearer
header and consume a streaming response; native browser-style EventSource APIs
may not support custom headers. The SSE stream periodically revalidates the
token, and sends counts, not full notifications. On disconnect, refresh the
token if appropriate, reconnect with backoff and refetch `/notifications`.
No push, SMS or email notification delivery is implemented.

## Field response and routing

| Method and path | Auth/roles | Parameters or JSON body | Success example | Additional errors |
| --- | --- | --- | --- | --- |
| GET `/assignments` | Bearer; staff, department-scoped or oversight | None | `200 {"data":[{"id":"77777777-7777-4777-8777-777777777777","incident_id":"33333333-3333-4333-8333-333333333333","assignment_status":"assigned","accepted_at":null}]}` | 403 |
| POST `/assignments/:id/accept` | Bearer; responders, matching department or ADMIN/DEOC | UUID ID; empty body | `201 {"data":{"id":"77777777-7777-4777-8777-777777777777","accepted":true}}` | 400, 403, 404, 409 |
| PATCH `/assignments/:id/status` | Bearer; responders, matching department or ADMIN/DEOC | `{"status":"en_route"}`; `on_scene`, `released`, `cancelled` subject to transitions | `200 {"data":{"id":"77777777-7777-4777-8777-777777777777","status":"en_route"}}` | 400, 403, 404, 409 |
| POST `/assignments/:id/field-reports` | Bearer; responders, matching department or ADMIN/DEOC | `{"body":"Synthetic team arrived"}`; 1–4000 nonblank; assignment must be accepted and active | `201 {"data":{"id":"88888888-8888-4888-8888-888888888888"}}` | 400, 403, 404, 409 |
| GET `/assignments/:id/field-reports` | Bearer; staff, scoped | UUID ID | `200 {"data":[{"id":"88888888-8888-4888-8888-888888888888","body":"Synthetic team arrived","reported_at":"2026-12-30T10:00:00.000Z"}]}` | 400, 403, 404 |
| POST `/routing/route` | Bearer; all roles; incident-scoped when using incident ID | `{"facilityId":"44444444-4444-4444-8444-444444444444","incidentId":"33333333-3333-4333-8333-333333333333"}` or replace `incidentId` with `"destination":{"latitude":12.51,"longitude":75.01}` | `201 {"data":{"distanceMetres":12000,"durationSeconds":1200,"geometry":{"type":"LineString","coordinates":[[75.0,12.5],[75.01,12.51]]},"snapDistancesMetres":[10,12],"limitations":"..."}}` | 400, 404, 422, 503 |
| POST `/routing/matrix` | Bearer; all roles; incident-scoped | `{"facilityIds":["44444444-4444-4444-8444-444444444444"],"incidentId":"33333333-3333-4333-8333-333333333333"}`; 1–20 unique facility IDs; or a manual `destination` | `201 {"data":{"results":[{"facilityId":"44444444-4444-4444-8444-444444444444","distanceMetres":12000,"durationSeconds":1200}],"limitations":"..."}}` | 400, 404, 422, 503 |

Routing is optional, uses local OSRM, and is not live traffic or hazard-aware;
null matrix entries are unreachable, not zero. Only ADMIN/DEOC can manually
approve `POST /dispatches`. Staff recommendations at
`GET /incidents/:id/recommendations` are provisional and role/department-scoped;
see [recommendation policy](phase-7c1-recommendations.md). A recommendation is
not an assignment. Device tracking, live traffic, offline sync, image upload,
push notifications and public routing providers are not implemented.

`openapi.json` is exported from this kit's synthetic server. Some generated
operations lack detailed response schemas and role metadata; this guide and the
current source clarify those gaps. Re-export and review the contract when the
backend changes.
