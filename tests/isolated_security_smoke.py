"""Test grants, RLS and rollback against the synthetic temporary cluster only."""
import os
import psycopg
socket=os.environ['RESQKSD_TEST_SOCKET']
assert socket.startswith('/private/tmp/resqksd-integration.')
def connect(user):
    return psycopg.connect(host=socket,port=55439,dbname='resqksd_import_test',user=user)
for user, query in [('test_app','SELECT count(*) FROM ingest.source_row'),('test_app','SELECT count(*) FROM secure.boat_party'),('test_unauthorized','SELECT count(*) FROM secure.boat_party'),('test_reader','UPDATE secure.boat_party SET phone = NULL')]:
    with connect(user) as conn:
        try:
            conn.execute(query)
        except psycopg.errors.InsufficientPrivilege:
            conn.rollback()
        else:
            raise AssertionError(f'{user} unexpectedly succeeded')
with connect('test_reader') as conn:
    assert conn.execute('SELECT count(*) FROM secure.boat_party').fetchone()[0] == 2
with connect('nihalnaushad') as conn:
    conn.execute('GRANT USAGE ON SCHEMA secure TO test_unauthorized')
    conn.execute('GRANT SELECT ON secure.boat_party TO test_unauthorized')
with connect('test_unauthorized') as conn:
    assert conn.execute('SELECT count(*) FROM secure.boat_party').fetchone()[0] == 0
with connect('test_import') as conn:
    try:
        with conn.transaction():
            conn.execute("INSERT INTO ingest.import_batch(status, tool_version) VALUES ('running','rollback-test')")
            conn.execute("SELECT 1/0")
    except psycopg.errors.DivisionByZero:
        pass
    assert conn.execute("SELECT count(*) FROM ingest.import_batch WHERE tool_version='rollback-test'").fetchone()[0] == 0
with connect('nihalnaushad') as conn:
    conn.execute('CREATE TABLE ingest.synthetic_future_acl_test (id integer)')
    conn.execute('CREATE FUNCTION ingest.synthetic_future_acl_test() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$')
    assert not conn.execute("SELECT has_table_privilege('test_app','ingest.synthetic_future_acl_test','SELECT')").fetchone()[0]
    assert not conn.execute("SELECT has_function_privilege('test_app','ingest.synthetic_future_acl_test()','EXECUTE')").fetchone()[0]
print('Actual non-superuser permission, reader, rollback and future-object ACL checks passed')
