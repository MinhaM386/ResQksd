"""Apply SCRAM only to the already-isolated, socket-only test cluster."""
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
kwargs = dict(host=socket, port=55439, dbname='resqksd_import_test', connect_timeout=3)
with psycopg.connect(user='nihalnaushad', **kwargs) as admin:
    assert admin.execute("SELECT current_setting('data_directory')").fetchone()[0] == str(data)
    admin.execute("CREATE ROLE synthetic_scram_login LOGIN NOSUPERUSER NOBYPASSRLS")
    admin.execute(sql.SQL('ALTER ROLE synthetic_scram_login PASSWORD {}').format(sql.Literal(secret)))
    admin.execute(sql.SQL('ALTER ROLE nihalnaushad PASSWORD {}').format(sql.Literal(admin_secret)))
    admin.commit()
    (data / 'pg_hba.conf').write_text('local all all scram-sha-256\nlocal replication all reject\n')
    assert admin.execute('SELECT pg_reload_conf()').fetchone()[0]
    for _ in range(30):
        time.sleep(.1)
        try:
            with psycopg.connect(user='synthetic_scram_login', password=secret, **kwargs):
                break
        except psycopg.OperationalError:
            continue
    else:
        raise AssertionError('SCRAM login failed after reload')
    for candidate in ('', 'incorrect-test-only'):
        try:
            with psycopg.connect(user='synthetic_scram_login', password=candidate, **kwargs):
                raise AssertionError('Incorrect or missing password succeeded')
        except psycopg.OperationalError:
            pass
    with psycopg.connect(user='nihalnaushad', password=admin_secret, **kwargs):
        pass
    rules=admin.execute('SELECT type,auth_method,error FROM pg_hba_file_rules ORDER BY rule_number').fetchall()
    assert rules == [('local','scram-sha-256',None),('local','reject',None)], rules
print('Isolated SCRAM: valid administrator and user succeeded; missing and incorrect credentials denied; replication rejected')
