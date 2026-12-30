# Android–web synthetic integration checklist

Use only the synthetic stack and accounts from [ANDROID_SETUP.md](../ANDROID_SETUP.md).
OSRM is not required for authentication, citizen reports, status or
notifications. The Android app is to be implemented by the mobile developer;
this checklist is not evidence that an Android build has been tested.

1. Start the stack; confirm Windows-host readiness at
   `http://127.0.0.1:3001/api/v1/health/ready` and Android connectivity via
   emulator `10.0.2.2:3001` or USB `adb reverse` to `127.0.0.1:3001`.
2. Register a new fictional citizen with a unique `@example.invalid` email,
   synthetic display name and password of at least 12 characters. Log in and
   call `/auth/me`; save no credentials in logs. Refresh once and verify the
   previous refresh token cannot be reused.
3. Obtain `/incident-categories`, submit a synthetic incident using a category
   UUID, severity and numeric latitude/longitude. Save the returned ID. The
   report starts unverified. On Android, check its detail and history.
4. Open `http://127.0.0.1:5174/` on the PC and sign in with the locally
   generated synthetic ADMIN account. In Incidents find that ID, open its
   details, verify it and activate it. Refresh Android and confirm the status
   and history changed. The reporter may see only their own reports unless
   another role grants access.
5. Check the relevant account's `/notifications` and authenticated SSE stream;
   generated notifications go to recipients other than the actor, so check the
   citizen after the admin changes status. SSE emits unread counts, not complete
   notification content; fetch the list after an update. Mark one read.
6. In the web app or synthetic API, report a fictional unit available and have
   an admin/coordinator explicitly approve its dispatch. A field user in the
   matching department accepts it, moves en route, submits a synthetic progress
   report and releases it. The coordinator resolves and closes the incident.
   Check the citizen sees the final status. No automatic dispatch occurs.
7. Confirm a citizen receives 403 for verification, dispatch, staff-only
   assignments and recommendations. A different citizen must not see the
   report; unrelated department staff must not access its assignment. Refresh
   and logout tests should reject a revoked/rotated token. Keep test accounts,
   URLs, responses and screenshots free of real personal data and secrets.

For API-only validation, run `node portable/verify.cjs` against the synthetic
stack from its extracted root. This writes synthetic records; it must never be
pointed at the main backend. It is not a substitute for Android device testing.
