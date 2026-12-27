#!/usr/bin/env python3
"""Switch local .env connection settings to the restricted importer without secrets."""
import os
from pathlib import Path
import stat
import tempfile

root = Path(__file__).resolve().parents[1]
env_path = root / '.env'
password_file = root / '.credentials' / 'resqksd_import_login.pgpass'
if not password_file.is_file() or stat.S_IMODE(password_file.stat().st_mode) != 0o600:
    raise SystemExit('Private password file missing or not mode 0600')
values = {
    'DATABASE_URL': 'postgresql://resqksd_import_login@127.0.0.1:5432/resqksd',
    'PGHOST': '127.0.0.1', 'PGPORT': '5432', 'PGDATABASE': 'resqksd',
    'PGUSER': 'resqksd_import_login', 'PGPASSFILE': str(password_file), 'PGSSLMODE': 'prefer',
}
lines = env_path.read_text(encoding='utf-8').splitlines(keepends=True)
result, seen = [], set()
for line in lines:
    key = line.split('=', 1)[0].strip() if '=' in line and not line.lstrip().startswith('#') else ''
    if key == 'PGPASSWORD':
        continue
    if key in values:
        if key not in seen:
            result.append(f'{key}={values[key]}\n')
            seen.add(key)
        continue
    result.append(line)
if result and not result[-1].endswith('\n'):
    result[-1] += '\n'
for key, value in values.items():
    if key not in seen:
        result.append(f'{key}={value}\n')
fd, name = tempfile.mkstemp(prefix='.env-update-', dir=root)
try:
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as output:
        output.writelines(result)
    os.replace(name, env_path)
except BaseException:
    if os.path.exists(name):
        os.unlink(name)
    raise
print('Updated .env for the restricted importer; no password stored in .env.')
