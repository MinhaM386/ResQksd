#!/usr/bin/env python3
"""Create a private local PostgreSQL password file via hidden terminal prompts."""
import getpass
import os
from pathlib import Path

root = Path(__file__).resolve().parents[1]
directory = root / '.credentials'
directory.mkdir(mode=0o700, exist_ok=True)
os.chmod(directory, 0o700)
roles = ('nihalnaushad', 'resqksd_import_login', 'resqksd_backend_login')
if any((directory / (role + '.pgpass')).exists() for role in roles):
    raise SystemExit('A credential file already exists; it was not overwritten.')
passwords = []
for role in roles:
    value = getpass.getpass(f'PostgreSQL password for {role}: ')
    if not value or '\n' in value or '\r' in value:
        raise SystemExit('Passwords must be nonempty and single-line; nothing was written.')
    passwords.append(value)
def escape(value):
    return value.replace('\\', '\\\\').replace(':', '\\:')
for role, password in zip(roles, passwords):
    fd = os.open(directory / (role + '.pgpass'), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as output:
        output.write(f'127.0.0.1:5432:resqksd:{role}:{escape(password)}\n')
print('Separate private password files created. Keep your administrator recovery session open.')
