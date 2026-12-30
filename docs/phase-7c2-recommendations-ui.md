# Phase 7C.2: recommendation review

Administrators and DEOC coordinators can request recommendations for a verified
active or in-progress incident from its **View report** details. They can also
select such an incident in the Dispatches assignment form and use the resulting
**Recommendations for selected incident** panel. Citizens do not see these
controls, and the backend also denies them access to the endpoint.

Results are grouped by department and separated into ranked recommendations
and resources requiring manual review. Each card shows the recorded facility,
resource ID and type, road estimate, report time, rank where applicable, and
the backend's reasons. Availability, capabilities and location are snapshots,
not assurances. Coverage and routing warnings must be considered before use.
See [the backend policy](phase-7c1-recommendations.md) for thresholds and limits.

**View route on district map** requests a fresh route for the facility and
incident. **Select for manual assignment** only selects the resource; it does
not dispatch it. The separate **Approve recommended assignment** action uses
the existing dispatch endpoint, which rechecks incident state, current reported
availability, department and concurrent assignments. The frontend also refuses
to submit a selected recommendation once its report has exceeded the policy's
age limit. Refresh recommendations and verify the actual resource before
assigning it. Stock quantities must be entered explicitly.

## Manual review using synthetic data

Use the separate synthetic environment described in the
[manual testing guide](manual-testing-guide.md). Do not create incidents,
availability reports or assignments in the main database for testing. The
synthetic backend must have local OSRM configured and a road graph available to
produce ranked, routed matches; without it, resources appear for review with a
routing warning. The seeded `Synthetic Fire Vehicle` type has no verified
capability mapping and may appear under manual review rather than ranked
recommendations. Do not treat it as a verified capability.

1. Sign in as a synthetic citizen, create a synthetic fire incident with valid
   coordinates, and sign out.
2. Sign in as a synthetic administrator or DEOC coordinator. Open Incidents,
   select **View report**, verify the report, then activate it. Confirm the
   recommendation button appears only once it is verified and active.
3. In Resources, record an available report for a synthetic unit. Return to the
   incident details, select **Recommend resources**, and inspect the department
   groups, ranked versus manual-review sections, timestamps and warnings.
   Refresh the results and confirm any stale or unknown reports are labeled.
4. For a card with a routed facility, select **View route on district map** and
   inspect the road line and estimate. If routing is stopped or the coordinates
   cannot be snapped, confirm the error or review status is displayed.
5. Return to the incident, request recommendations again and select a fresh
   resource for manual assignment. Confirm that selection alone creates no
   assignment. Review the incident and resource in Dispatches, then select
   **Approve recommended assignment**. The backend may reject the request if
   availability or assignment state has changed; refresh and verify rather
   than bypassing that rejection.
6. As the synthetic field user, accept the assignment, update its progress and
   release it. As the coordinator, resolve and close the incident. Confirm a
   citizen cannot access the recommendation controls or API.

The local OSRM setup and its coverage limitations are documented in
[Phase 7B](phase-7b-routing.md). The containerized synthetic setup requires
its optional routing profile; its backend cannot use the host's loopback
address directly. See the [synthetic setup](teammate-testing-setup.md).

On 30 December 2026, the end-to-end browser workflow passed against a separate
synthetic PostgreSQL copy and real local OSRM road data, including citizen API
denial, road-distance and ETA ranking, route visualization and explicit
assignment. This does not prove coverage for every real incident. Mocked browser checks also passed at desktop and
mobile sizes for refresh, empty results, incomplete coverage, stale and expired
reports, routing outage and retry, and an assignment conflict. The frontend
build and lint passed; lint reports two existing effect warnings. Backend lint,
typecheck and all 21 unit tests passed.
