"""Test candidate local, IPv4 and IPv6 HBA rules only in the test cluster."""
import os
import secrets
import time
from pathlib import Path
import psycopg
from psycopg import sql

socket = os.environ['RESQKSD_TEST_SOCKET']
if not socket.startswith('/private/tmp/resqksd-integration.'):
    raise SystemExit('Refusing non-test socket')
data = Path(socket) / 'pgdata'
secret = secrets.token_urlsafe(32)
admin_secret = secrets.token_urlsafe(32)
base = dict(port=55439, dbname='resqksd_import_test', connect_timeout=3)
with psycopg.connect(host=socket, user='nihalnaushad', **base) as admin:
    assert admin.execute("SELECT current_setting('data_directory')").fetchone()[0] == str(data)
    admin.execute(sql.SQL('ALTER ROLE synthetic_scram_login PASSWORD {}').format(sql.Literal(secret)))
    admin.execute(sql.SQL('ALTER ROLE nihalnaushad PASSWORD {}').format(sql.Literal(admin_secret)))
    admin.commit()
    (data / 'pg_hba.conf').write_text('local all all scram-sha-256\nhost all all 127.0.0.1/32 scram-sha-256\nhost all all ::1/128 scram-sha-256\nlocal replication all reject\nhost replication all 127.0.0.1/32 reject\nhost replication all ::1/128 reject\n')
    assert admin.execute('SELECT pg_reload_conf()').fetchone()[0]
    time.sleep(.5)
    for host in (socket, '127.0.0.1', '::1'):
        with psycopg.connect(host=host,user='synthetic_scram_login',password=secret,**base):
            pass
        for bad in ('', 'invalid-test-password'):
            try:
                with psycopg.connect(host=host,user='synthetic_scram_login',password=bad,**base):
                    raise AssertionError('Invalid credential succeeded')
            except psycopg.OperationalError:
                pass
        with psycopg.connect(host=host,user='nihalnaushad',password=admin_secret,**base):
            pass
    rules=admin.execute('SELECT auth_method,error FROM pg_hba_file_rules ORDER BY rule_number').fetchall()
    assert rules == [('scram-sha-256',None)]*3+[('reject',None)]*3
print('Socket, IPv4 and IPv6 SCRAM positive/negative checks passed; replication reject rules parsed')
