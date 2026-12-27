# Authentication and database access

Citizen self-registration creates only `CITIZEN`; authenticated `ADMIN` may
provision staff in the explicitly allowed department roles. Initial administrator
setup is a one-time interactive CLI guarded by an advisory transaction lock and
an existing-admin check. It never creates a default password or embeds one in
arguments. Keep terminal access and backend database credentials restricted.
Citizen email verification, account recovery and staff identity vetting are not
yet implemented; do not use self-registration as proof of identity.

Passwords use Node's scrypt with random salts. Access tokens last 15 minutes;
refresh tokens last seven days and are stored only as SHA-256 digests in
`iam.refresh_session`. Refresh rotates the session inside a locked transaction;
logout revokes it and immediately invalidates associated access tokens. The
guard checks session and current role membership on every protected request.
JWT secrets must be distinct, randomly generated, private and at least 32
characters. Authentication endpoints and global traffic use in-memory per-IP
rate limiting. This is per process and resets on restart; use a shared rate-limit
store and carefully configured trusted proxy before multi-instance deployment.

Migration 0007 grants only required SELECT and authentication INSERT/UPDATE
rights to `resqksd_app`, including only selected non-PII columns of `asset.boat`.
Migration 0008, when approved, adds only the operational grants required for
incident, resource, relief and dispatch functions. Neither migration grants
ingestion or private boat-party access. The API never returns boat
owner/proprietor data.
The service role's ability to insert IAM memberships is powerful: compromise of
the service credential is a privilege-escalation risk. A future security
hardening migration should replace direct IAM writes with carefully audited,
least-privilege database functions or a separate provisioning service.

Secure transport, secret rotation, account lockout/recovery and security audit
events must be designed before production use. `trust proxy` is disabled by
default; enable it only behind one trusted proxy. The backend is not an
emergency dispatch system and must not interpret imported source records as
live availability.

Phase 5B implements minimal transaction-coupled operational audit entries without
storing incident narratives, passwords, tokens or boat-party data. A complete
security event pipeline, tamper-resistant external audit storage and identity
vetting remain outstanding. The shared backend role has table-level privileges;
record scoping is enforced by the service and depends on all API writers using
the same authorization and stock advisory-lock rules.
