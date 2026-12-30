# Phase 7C.1: resource recommendations

`GET /api/v1/incidents/:id/recommendations` is an authenticated, read-only
snapshot. It creates no recommendation, reservation, dispatch, notification,
or audit record. Manual DEOC approval and all existing dispatch-time checks
remain required. Concurrent changes may make a result out of date immediately.

Administrators, DEOC coordinators and the District Collector can see resource
candidates across departments. Fire, police, health and local-authority staff
are limited to their current department memberships. Citizens cannot use the
endpoint. The existing incident visibility check applies before resource
lookup; the incident must be verified and active or in progress. An invisible
incident returns 404 and an ineligible incident returns 409.

## Response

The response has `data.incident` (ID, category code and severity),
`data.recommendations` (ranked provisional matches), `data.requiresReview`
(other non-excluded candidates), and `data.meta` (time, scope, thresholds,
limits and caveats). Each candidate includes its ID, kind, recorded name,
department and origin facility, availability state and timestamp, provisional
type match, recorded condition, route status and estimates, and explicit
reasons. Stock also includes its reported available quantity and unit.

Road route status is `routed`, `unroutable`, `unavailable`, `missing_location`
or `not_checked`. Distance and duration are null unless OSRM returned both.
An unavailable OSRM service does not cause straight-line fallback or a ranked
recommendation. The underlying routing service enforces its local-only endpoint,
timeout, incident authorization and 1 km snap limit. Recorded facility
coordinates are not evidence of a resource's current position. The restricted
application role cannot read the boat home-facility field, so boat origins are
unknown; a police jurisdiction is not treated as a boat location.

## Deterministic policy

1. The latest reported unavailable unit, a stock report with zero available
   quantity, an unfit or under-repair vehicle, and any resource with an active
   assignment (`assigned`, `en_route`, or `on_scene`) are excluded. A stock
   with any active assignment is excluded as a whole, even if its reported
   quantity is larger. Unreported resources are not assumed unavailable.
2. For high or critical severity, an available report is fresh for 30 minutes;
   for low or moderate severity, 60 minutes. These are preliminary policy
   thresholds, not evidence of current availability. A report at or before the
   latest release is stale, matching the existing dispatch freshness rule. A
   missing or future timestamp and an unknown status are unknown. Stale and
   unknown resources are shown only under `requiresReview`.
3. Department policy is provisional: FIRE considers Fire and Rescue, Health,
   and Police; FLOOD also considers Local Authority; MEDICAL considers Health,
   Fire and Rescue, and Police. Other or unmatched departments and incident
   categories are marked unknown, not excluded as impossible.
4. A small, explicit type-label policy identifies potential matches: the
   recorded fire-engine/water-tender/water-mist labels for FIRE; recorded boat
   kind for FLOOD; and recorded ambulance type for FIRE, FLOOD or MEDICAL.
   This is a label match only. The schema has no verified mapping of resources
   to incident capabilities, so every result has `capabilityVerified: false`;
   crew, equipment, suitability and actual location require human verification.
   Stocks and unmatched labels have unknown suitability, not inferred skills.
5. Only a provisional type match, policy-matched department, fresh available
   report, non-unknown vehicle condition and a successful road estimate enter
   `recommendations`. They are ordered by increasing estimated duration, then
   distance, then resource ID. All other non-excluded items go to
   `requiresReview`. OSRM estimates do not include live traffic, flooding,
   landslides, road closures or emergency-vehicle privileges.

The endpoint examines at most 500 visible, non-excluded resources in stable
kind/ID order and requests routes for at most 40 distinct recorded facilities,
prioritizing provisional type, department and freshness matches. This bounds
work but can omit better resources. `candidatesTruncated`,
`routingFacilitiesChecked`, `routingFacilitiesSkipped` and each route status
make incomplete coverage visible; rankings apply only to evaluated candidates.
OSRM calls use batches of four independent facility requests so one unsnappable
location does not hide results for other facilities.

## Test results

On 28 December 2026, backend lint, typecheck and build passed; all 21 unit
tests passed. The synthetic PostgreSQL and HTTP integration test passed with
multiple departments, role and incident restrictions, exclusions, freshness,
missing origins and a simulated routing outage. It used a separate temporary
cluster and synthetic authentication and routing responses. A separate
read-only check verified the candidate query against the main database's
restricted application role. A temporary backend startup returned 401 for an
unauthenticated recommendation request. An authenticated request against a
real incident was not made, so review with authorized data is still needed.

## Verification and manual testing

`npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` run the
backend checks. `test/recommendations.spec.ts` tests freshness, category
matching, department scope, multiple departments, sorting, visibility and OSRM
failures. `test/recommendations-integration.cjs` creates synthetic fixtures
only in a deliberately isolated test database and checks HTTP role restrictions,
incident visibility, the real SQL selection, exclusions, stale and unknown
reports, missing origins and routing failures. It requires a fresh database
named `resqksd_rec_test` or `resqksd_rec_test_<number>` on a socket under a
dedicated `/private/tmp/resqksd-rec.*` cluster at port 56471. The harness checks
the socket, database name, cluster data directory and absence of a TCP server;
it sets the test session read-only after creating fixtures. Never point it at
the main or teammate databases. Its OSRM responses and authentication identities
are synthetic.

To review with real data, start the local OSRM service and backend as described
in [Phase 7B](phase-7b-routing.md), then call the endpoint with a token for an
authorized role and a verified active incident. The frontend review workflow is
described in [Phase 7C.2](phase-7c2-recommendations-ui.md). A result with no ranked matches is expected when capabilities, reports,
locations or routes are missing. Do not create test incidents or availability
reports in the main database.
