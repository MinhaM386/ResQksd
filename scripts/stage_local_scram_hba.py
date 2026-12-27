#!/usr/bin/env python3
"""Stage a reviewed SCRAM HBA file, retaining comments and formatting."""
import os
from pathlib import Path
import re

source = Path('/opt/homebrew/var/postgresql@19/pg_hba.conf')
destination = Path(__file__).resolve().parents[1] / '.backups' / 'pg_hba.scram.proposed.conf'
expected = {
    ('local', 'all', 'all'): 'scram-sha-256',
    ('host', 'all', 'all', '127.0.0.1/32'): 'scram-sha-256',
    ('host', 'all', 'all', '::1/128'): 'scram-sha-256',
    ('local', 'replication', 'all'): 'reject',
    ('host', 'replication', 'all', '127.0.0.1/32'): 'reject',
    ('host', 'replication', 'all', '::1/128'): 'reject',
}
seen = set()
result = []
for line in source.read_text(encoding='utf-8').splitlines(keepends=True):
    body = line.split('#', 1)[0]
    tokens = body.split()
    if not tokens:
        result.append(line)
        continue
    if tokens[0] not in ('local', 'host'):
        raise SystemExit('Unexpected HBA directive: review required')
    prefix_length = 3 if tokens[0] == 'local' else 4
    key = tuple(tokens[:prefix_length])
    if key not in expected or key in seen or len(tokens) != prefix_length + 1 or tokens[-1] != 'trust':
        raise SystemExit('HBA rules changed or are unexpected: review required')
    seen.add(key)
    match = list(re.finditer(r'\S+', body))[-1]
    result.append(line[:match.start()] + expected[key] + line[match.end():])
if seen != set(expected):
    raise SystemExit('HBA rules incomplete: review required')
fd = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w', encoding='utf-8') as output:
    output.writelines(result)
print('Staged HBA rules; original file remains unchanged.')
