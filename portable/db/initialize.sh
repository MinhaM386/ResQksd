#!/bin/sh
set -eu
[ "$POSTGRES_DB" = resqksd_synthetic ] || exit 1
root=${RESQKSD_INIT_ROOT:-/opt/resqksd}
p() { psql -X -q -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" "$@"; }
for f in "$root"/migrations/000[1-5]_*.sql; do p -f "$f"; done
p -f "$root"/roles/0006_provision_roles.sql
p -f "$root"/migrations/0006_ingest_security_and_data_integrity.sql
p -f "$root"/roles/0006_transfer_application_ownership.sql
p -f "$root"/roles/0006_provision_login_identities.sql
for f in "$root"/migrations/000[7-9]_*.sql; do p -f "$f"; done
p <<'SQL'
\getenv backend_password BACKEND_DB_PASSWORD
ALTER ROLE resqksd_backend_login PASSWORD :'backend_password';
SQL
p -f "$root"/synthetic.sql
