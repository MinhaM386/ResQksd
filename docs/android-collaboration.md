# Android and backend collaboration

Use a separate Git branch and directory so mobile work does not disrupt web
development. The ZIP is a snapshot without Git history; clone the shared
repository to use branches, and compare its version and uncommitted snapshot
notes in `VERSION.md` before assuming that a commit contains this exact kit.

```sh
git switch main
git pull --ff-only
git switch -c feature/android-app
```

Use `mobile-android/` for the Android project. Commit only Android code and
agreed contract changes; never commit `portable/private/`, local `.env` files,
tokens, backups, real datasets, or build outputs. Avoid rewriting shared
backend/web code without coordination. Open a pull request for review; do not
merge or deploy without the team's normal approval.

For an API change, agree on a versioned request/response and authorization
contract before implementation. The backend owner updates its implementation,
tests and exported `openapi.json`, describes compatibility and rollout, and
notifies the mobile developer through the team's agreed channel. The Android
developer updates DTOs and contract tests on the feature branch. Never assume
that a missing Swagger response schema represents an empty response: the
running implementation and [Android API guide](android-api-guide.md) currently
contain details the generated spec does not fully describe. Coordinate changes
to error handling, roles, pagination, refresh rotation and SSE explicitly.
