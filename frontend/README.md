# ResQksd frontend

The React/Vite frontend uses the ResQksd backend and preserves the existing visual design. Install with `npm ci`, then run `npm run dev` from this directory. By default Vite serves http://127.0.0.1:5173 and proxies `/api` to http://127.0.0.1:3000. Start the backend separately using its README. The live Phase 5C interface requires the backend built with Phase 5C and approved migration 0009 applied to its database.

Tokens stay in memory in the current browser tab; reload ends the session. Sign out when finished. Coordinates are shown as a point plot without a basemap or routing; unknown availability is not treated as zero. Notifications and department messages are internal; no emergency SMS or email is sent. See `../backend/docs/frontend-integration.md` for supported workflows and limitations.

Use `npm run lint` and `npm run build` for local checks. `npm run test:e2e` requires the dedicated synthetic test cluster and test servers and refuses a non-test socket. Never run synthetic workflows against the main database.
