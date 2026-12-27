"""Synthetic integration harness. Run only against the dedicated temporary cluster."""
import csv
import importlib.util
import os
from pathlib import Path
import sys
import psycopg

socket = os.environ['RESQKSD_TEST_SOCKET']
test_db = os.environ.get('RESQKSD_TEST_DB', 'resqksd_import_test')
if test_db not in ('resqksd_import_test', 'resqksd_backend_test', 'resqksd_backend_test_v2', 'resqksd_phase5c_test'):
    raise SystemExit('Refusing non-test database')
if not socket.startswith('/private/tmp/resqksd-integration.'):
    raise SystemExit('Refusing non-test socket')
root = Path(socket) / 'synthetic'
raw = root / 'data' / 'raw'
raw.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('resqksd_import', Path(__file__).resolve().parents[1] / 'scripts/import_data.py')
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
module.ROOT, module.RAW = root, raw

fixtures = {
 'villages': [dict(taluk='Synthetic Taluk',village='Synthetic Village',mobile='',phone='')],
 'fire_stations': [dict(id='TFS1',station_name='Synthetic Fire',location='Synthetic',latitude='12.5',longitude='75.0',operational_vehicle_count='1',tel_number='',phone_number='')],
 'vehicles': [dict(id='TV1',fire_station_id='TFS1',vehicle_type='Synthetic',registration_number='TEST-001',make='',model='',condition='Fit'),dict(id='TV2',fire_station_id='MISSING',vehicle_type='Synthetic',registration_number='TEST-002',make='',model='',condition='Fit')],
 'hospitals': [dict(id='TH1',hospital_name='Synthetic Hospital',address='Synthetic',phone='',latitude='',longitude='75.0',emergency_beds='Unknown',ambulance_available='',available_24_7='')],
 'police': [dict(id='TP1',station_name='Synthetic Police',station_type='Police',address='Synthetic',phone='',latitude='NaN',longitude='181')],
 'camps': [dict(zip(('Sl.No','District','Camp','Ownership','Village','Y','X','Type','Capacity','Toilets','DisabledFriendly'),('TC1','Synthetic','Synthetic Camp','','Synthetic Village','12.4','75.1','','2hall','',''))),dict(zip(('Sl.No','District','Camp','Ownership','Village','Y','X','Type','Capacity','Toilets','DisabledFriendly'),('TC2','Synthetic','Synthetic Camp 2','','Unknown','22.5','75.0','','','','')))],
 'boats': [dict(zip(('Sl. No.','District','Type','Mechanised/Other','Name of the owner','Address of the owner','Contact of owner','Name of proprietor','Address of proprietor','Contact of proprietor','Maximun Capacity','Ownership','Police Station Limit'),('TB1','Synthetic','Boat','Other','Synthetic Owner','Synthetic Address','000','Synthetic Proprietor','Synthetic Address','000','4','Private','')))]
}
for ds in module.DATASETS:
    if not ds.required:
        continue
    with (raw / ds.filename).open('w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=ds.headers)
        writer.writeheader()
        writer.writerows(fixtures[ds.loader])

dsn = f'host={socket} port=55439 dbname={test_db} user=test_import'
with psycopg.connect(dsn) as conn:
    db, user = conn.execute("SELECT current_database(), current_user").fetchone()
    assert (db, user) == (test_db,'test_import')
with psycopg.connect(f'host={socket} port=55439 dbname={test_db} user=nihalnaushad') as conn:
    assert conn.execute("SELECT current_setting('data_directory')").fetchone()[0] == socket + '/pgdata'
    print('Verified isolated test database and non-superuser importer')

def counts():
    with psycopg.connect(f'host={socket} port=55439 dbname={test_db} user=nihalnaushad') as conn:
        tables=['ingest.source_row','ingest.import_issue','core.facility','core.location','ref.village','asset.vehicle','asset.boat','relief.camp','secure.boat_party']
        return {t: conn.execute('SELECT count(*) FROM '+t).fetchone()[0] for t in tables}

sys.argv=['import_data.py','--database-url',dsn,'--report',str(root/'summary.json')]
module.main()
first=counts()
module.main()
second=counts()
assert first == second, (first,second)
assert first == {'ingest.source_row':9,'ingest.import_issue':7,'core.facility':5,'core.location':5,'ref.village':1,'asset.vehicle':1,'asset.boat':1,'relief.camp':2,'secure.boat_party':2}, first
with psycopg.connect(f'host={socket} port=55439 dbname={test_db} user=nihalnaushad') as conn:
    assert conn.execute("SELECT count(*) FROM ingest.import_batch").fetchone()[0] >= 2
    assert conn.execute("SELECT count(*) FROM core.location WHERE geog IS NOT NULL AND ST_SRID(geog::geometry)=4326 AND ST_X(geog::geometry)=75 AND ST_Y(geog::geometry)=12.5").fetchone()[0] == 1
    assert conn.execute("SELECT count(*) FROM core.location WHERE geog IS NULL").fetchone()[0] == 3
    assert conn.execute("SELECT count(*) FROM ingest.import_issue WHERE code='FK_NOT_FOUND'").fetchone()[0] == 1
    assert conn.execute("SELECT count(*) FROM ingest.source_row WHERE raw_data->>'Name of the owner'='Synthetic Owner'").fetchone()[0] == 1
print('Synthetic datasets, spatial checks, raw provenance and idempotency passed:', first)

with psycopg.connect(f'host={socket} port=55439 dbname={test_db} user=nihalnaushad') as conn:
    batches_before=conn.execute('SELECT count(*) FROM ingest.import_batch').fetchone()[0]
def controlled_failure(self, rows):
    raise RuntimeError('synthetic controlled failure')
module.Importer.vehicles=controlled_failure
try:
    module.main()
except RuntimeError as exc:
    assert str(exc) == 'synthetic controlled failure'
else:
    raise AssertionError('Expected controlled failure')
with psycopg.connect(f'host={socket} port=55439 dbname={test_db} user=nihalnaushad') as conn:
    assert conn.execute('SELECT count(*) FROM ingest.import_batch').fetchone()[0] == batches_before
assert counts() == second
print('Importer transaction rollback passed')
