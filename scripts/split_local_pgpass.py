#!/usr/bin/env python3
"""Separate the locally created combined password file by database identity."""
import os
from pathlib import Path

directory = Path(__file__).resolve().parents[1] / '.credentials'
source = directory / 'resqksd.pgpass'
roles = ('nihalnaushad', 'resqksd_import_login', 'resqksd_backend_login')
records = {}
for line in source.read_text(encoding='utf-8').splitlines():
    parts = line.split(':', 4)
    if len(parts) != 5 or parts[0:3] != ['127.0.0.1', '5432', 'resqksd'] or parts[3] not in roles or parts[3] in records:
        raise SystemExit('Unexpected credential-file format; no changes made')
    records[parts[3]] = line
if set(records) != set(roles):
    raise SystemExit('Expected credentials missing; no changes made')
for role in roles:
    if (directory / (role + '.pgpass')).exists():
        raise SystemExit('A destination credential file exists; no changes made')
for role in roles:
    fd = os.open(directory / (role + '.pgpass'), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as output:
        output.write(records[role] + '\n')
print('Created separate private credential files; original is unchanged pending verification.')
