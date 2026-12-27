#!/usr/bin/env python3
"""Idempotent ResQksd CSV import. Requires migrations 0001-0006 and DATABASE_URL."""
from __future__ import annotations

import argparse, csv, hashlib, json, os, re, sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Callable

import psycopg
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
DISTRICT_ENVELOPE = (Decimal("11.5"), Decimal("13.1"), Decimal("74.3"), Decimal("76.0"))

@dataclass(frozen=True)
class Dataset:
    filename: str
    headers: tuple[str, ...]
    loader: str
    required: bool = True

DATASETS = (
    Dataset("kasaragod_taluk_villages.csv", ("taluk","village","mobile","phone"), "villages"),
    Dataset("fire_stations_updated.csv", ("id","station_name","location","latitude","longitude","operational_vehicle_count","tel_number","phone_number"), "fire_stations"),
    Dataset("fire_station_vehicles.csv", ("id","fire_station_id","vehicle_type","registration_number","make","model","condition"), "vehicles"),
    Dataset("kasaragod_hospitals.csv", ("id","hospital_name","address","phone","latitude","longitude","emergency_beds","ambulance_available","available_24_7"), "hospitals"),
    Dataset("kasaragod_police_stations_updated.csv", ("id","station_name","station_type","address","phone","latitude","longitude"), "police"),
    Dataset("kasaragod_monsoon_camps.csv", ("Sl.No","District","Camp","Ownership","Village","Y","X","Type","Capacity","Toilets","DisabledFriendly"), "camps"),
    Dataset("Recue-Boat-Details .csv", ("Sl. No.","District","Type","Mechanised/Other","Name of the owner","Address of the owner","Contact of owner","Name of proprietor","Address of proprietor","Contact of proprietor","Maximun Capacity","Ownership","Police Station Limit"), "boats"),
    # These are intentionally optional: no such files exist in data/raw today.
    Dataset("fire_and_rescue_resource_inventory.csv", ("resource_name","source_location","quantity"), "resources", False),
    Dataset("police_department_resource_inventory.csv", ("resource_name","source_location","quantity"), "resources", False),
)

@dataclass
class Summary:
    files: dict[str, int] = field(default_factory=dict)
    imported: Counter = field(default_factory=Counter)
    review: list[dict] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)

    def flag(self, dataset, row, code, message):
        self.review.append({"dataset": dataset, "row": row, "code": code, "message": message})

def txt(value): return value.strip() if value is not None else ""
def decimal(value):
    try:
        number = Decimal(txt(value)) if txt(value) else None
        return number if number is not None and number.is_finite() else None
    except InvalidOperation: return None
def integer(value):
    try:
        d = decimal(value)
        return int(d) if d is not None and d == d.to_integral_value() else None
    except (ValueError, TypeError): return None
def digest(path): return hashlib.sha256(path.read_bytes()).digest()

class Importer:
    def __init__(self, conn, summary): self.conn, self.s = conn, summary
    def one(self, query, params=()):
        with self.conn.cursor() as cur:
            cur.execute(query, params); row = cur.fetchone(); return row[0] if row else None
    def exec(self, query, params=()):
        with self.conn.cursor() as cur: cur.execute(query, params)
    def entity_source(self, row_id, kind, entity_id):
        self.exec("""INSERT INTO ingest.entity_source(source_row_id,entity_type,entity_id,mapping_version)
                     VALUES (%s,%s,%s,'csv-v1') ON CONFLICT DO NOTHING""", (row_id, kind, entity_id))
    def issue(self, row_id, field, code, message, severity="warning"):
        self.exec("""INSERT INTO ingest.import_issue(source_row_id,field_name,severity,code,message)
                     VALUES (%s,%s,%s,%s,%s) ON CONFLICT (source_row_id,code,field_name) DO NOTHING""", (row_id, field, severity, code, message))
    def coordinates(self, rid, dataset, row_number, lat_raw, lon_raw, fields):
        lat, lon = decimal(lat_raw), decimal(lon_raw)
        valid_lat = lat is not None and -90 <= lat <= 90
        valid_lon = lon is not None and -180 <= lon <= 180
        if not (valid_lat and valid_lon):
            self.issue(rid, fields, 'INVALID_COORDINATE', 'Missing, non-finite, non-numeric or out-of-range coordinate', 'error')
            self.s.flag(dataset, row_number, 'INVALID_COORDINATE', 'No spatial point created')
            return lat if valid_lat else None, lon if valid_lon else None, False
        within = DISTRICT_ENVELOPE[0] <= lat <= DISTRICT_ENVELOPE[1] and DISTRICT_ENVELOPE[2] <= lon <= DISTRICT_ENVELOPE[3]
        if not within:
            self.issue(rid, fields, 'OUTSIDE_DISTRICT_ENVELOPE', 'Coordinate outside review envelope')
            self.s.flag(dataset, row_number, 'OUTSIDE_DISTRICT_ENVELOPE', 'No spatial point created')
        return lat, lon, within
    def seed_org(self, code, name):
        dep = self.one("""INSERT INTO ref.department(code,name) VALUES (%s,%s)
                        ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name RETURNING department_id""", (code,name))
        return self.one("""INSERT INTO core.organization(department_id,name,organization_type) VALUES (%s,%s,'government')
                        ON CONFLICT(department_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING organization_id""", (dep, name))
    def location(self, address, lat, lon, valid_point=True, village_id=None):
        if valid_point and lat is not None and lon is not None:
            return self.one("""INSERT INTO core.location(address_text,village_id,source_latitude,source_longitude,geog)
              VALUES (%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography) RETURNING location_id""", (address,village_id,lat,lon,lon,lat))
        return self.one("INSERT INTO core.location(address_text,village_id,source_latitude,source_longitude) VALUES (%s,%s,%s,%s) RETURNING location_id", (address,village_id,lat,lon))
    def stage(self, batch_id, ds, path):
        raw = path.read_bytes(); sha = hashlib.sha256(raw).digest()
        with path.open(encoding="utf-8-sig", newline="") as f: rows = list(csv.DictReader(f))
        actual = tuple(rows[0].keys()) if rows else tuple(csv.DictReader(path.open(encoding="utf-8-sig", newline="")).fieldnames or ())
        file_id = self.one("""INSERT INTO ingest.source_file(import_batch_id,original_path,sha256,encoding,header,row_count)
          VALUES (%s,%s,%s,'utf-8',%s,%s) ON CONFLICT(sha256) DO UPDATE SET original_path=EXCLUDED.original_path
          RETURNING source_file_id""", (batch_id, str(path.relative_to(ROOT)), sha, Jsonb(list(actual)), len(rows)))
        self.exec("INSERT INTO ingest.import_batch_source_file(import_batch_id,source_file_id) VALUES (%s,%s) ON CONFLICT DO NOTHING", (batch_id,file_id))
        staged=[]
        for n, row in enumerate(rows, 2):
            row_id=self.one("""INSERT INTO ingest.source_row(source_file_id,row_number,raw_data,row_hash)
              VALUES (%s,%s,%s,%s) ON CONFLICT(source_file_id,row_number) DO UPDATE SET validation_status=ingest.source_row.validation_status
              RETURNING source_row_id""", (file_id,n,Jsonb(row),hashlib.sha256(json.dumps(row,sort_keys=True).encode()).digest()))
            staged.append((row_id,n,row))
        self.s.files[ds.filename]=len(rows)
        if actual != ds.headers:
            for row_id,n,_ in staged[:1]: self.issue(row_id,None,"HEADER_MISMATCH",f"Expected {ds.headers}; found {actual}","error")
            if staged:
                self.exec("UPDATE ingest.source_row SET validation_status='invalid' WHERE source_row_id=ANY(%s::uuid[])", ([item[0] for item in staged],))
            self.s.flag(ds.filename, 1, "HEADER_MISMATCH", "file staged but transformation skipped")
            return []
        return staged
    def facility(self, org, source_id, name, kind, address, lat, lon, source_row, point_ok=True, phone=None, village_id=None):
        with self.conn.cursor() as cur:
            cur.execute("SELECT facility_id, location_id FROM core.facility WHERE organization_id=%s AND source_identifier=%s", (org, source_id))
            existing=cur.fetchone()
        if existing:
            fid, loc = existing
            if point_ok and lat is not None and lon is not None:
                self.exec("""UPDATE core.location SET address_text=%s,village_id=%s,source_latitude=%s,source_longitude=%s,
                  geog=ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography WHERE location_id=%s""", (address,village_id,lat,lon,lon,lat,loc))
            else:
                self.exec("UPDATE core.location SET address_text=%s,village_id=%s,source_latitude=%s,source_longitude=%s,geog=NULL WHERE location_id=%s", (address,village_id,lat,lon,loc))
        else:
            loc=self.location(address,lat,lon,point_ok,village_id)
        fid=self.one("""INSERT INTO core.facility(organization_id,location_id,facility_type,name,source_identifier,phone_text)
          VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(organization_id,source_identifier)
          DO UPDATE SET name=EXCLUDED.name, location_id=EXCLUDED.location_id, phone_text=EXCLUDED.phone_text RETURNING facility_id""", (org,loc,kind,name,source_id,phone))
        self.entity_source(source_row,"core.facility",fid); self.s.imported["core.facility"] += 1; return fid
    def unique_village(self, name):
        with self.conn.cursor() as cur:
            cur.execute("SELECT village_id FROM ref.village WHERE name=%s", (name,)); values=cur.fetchall()
        return values[0][0] if len(values) == 1 else None

    def villages(self, rows):
        did=self.one("INSERT INTO ref.district(name,state_name) VALUES('Kasaragod','Kerala') ON CONFLICT(name,state_name) DO UPDATE SET name=EXCLUDED.name RETURNING district_id")
        for rid,n,r in rows:
            taluk=self.one("""INSERT INTO ref.taluk(district_id,name,source_name) VALUES(%s,%s,%s)
              ON CONFLICT(district_id,name) DO UPDATE SET source_name=EXCLUDED.source_name RETURNING taluk_id""", (did,txt(r['taluk']),txt(r['taluk'])))
            vid=self.one("""INSERT INTO ref.village(taluk_id,name,source_name,office_mobile,office_phone) VALUES(%s,%s,%s,%s,%s)
              ON CONFLICT(taluk_id,name) DO UPDATE SET office_mobile=EXCLUDED.office_mobile,office_phone=EXCLUDED.office_phone RETURNING village_id""", (taluk,txt(r['village']),txt(r['village']),txt(r['mobile']) or None,txt(r['phone']) or None))
            self.entity_source(rid,"ref.village",vid); self.s.imported["ref.village"] += 1
    def fire_stations(self, rows):
        org=self.seed_org("FIRE_RESCUE","Kasaragod Fire and Rescue")
        for rid,n,r in rows:
            lat,lon,ok=self.coordinates(rid,'fire_stations',n,r['latitude'],r['longitude'],'latitude/longitude')
            fid=self.facility(org,txt(r['id']),txt(r['station_name']),'fire_station',txt(r['location']),lat,lon,rid,ok,txt(r['tel_number']) or txt(r['phone_number']))
            self.exec("""INSERT INTO core.fire_station(facility_id,source_station_id,reported_operational_vehicle_count) VALUES(%s,%s,%s)
              ON CONFLICT(facility_id) DO UPDATE SET reported_operational_vehicle_count=EXCLUDED.reported_operational_vehicle_count""",(fid,txt(r['id']),integer(r['operational_vehicle_count'])))
            self.s.imported['core.fire_station']+=1
    def vehicles(self, rows):
        for rid,n,r in rows:
            fs=self.one("SELECT facility_id FROM core.fire_station WHERE source_station_id=%s",(txt(r['fire_station_id']),)) if txt(r['fire_station_id']) else None
            if not fs: self.issue(rid,'fire_station_id','FK_NOT_FOUND',txt(r['fire_station_id']),'error'); self.s.flag('fire_station_vehicles',n,'FK_NOT_FOUND',txt(r['fire_station_id'])); continue
            condition={'fit':'fit','unfit':'unfit'}.get(txt(r['condition']).lower(),'unknown')
            vid=self.one("""INSERT INTO asset.vehicle(home_facility_id,source_vehicle_id,registration_number,vehicle_type,make,model,condition_status)
              VALUES(%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(source_vehicle_id) DO UPDATE SET home_facility_id=EXCLUDED.home_facility_id, registration_number=EXCLUDED.registration_number, vehicle_type=EXCLUDED.vehicle_type,make=EXCLUDED.make,model=EXCLUDED.model,condition_status=EXCLUDED.condition_status RETURNING vehicle_id""",(fs,txt(r['id']),txt(r['registration_number']),txt(r['vehicle_type']),txt(r['make']) or None,txt(r['model']) or None,condition))
            self.entity_source(rid,'asset.vehicle',vid); self.s.imported['asset.vehicle']+=1
    def hospitals(self, rows):
        org=self.seed_org('HEALTH','Kasaragod Health Department')
        for rid,n,r in rows:
            lat,lon,ok=self.coordinates(rid,'hospitals',n,r['latitude'],r['longitude'],'latitude/longitude')
            fid=self.facility(org,txt(r['id']),txt(r['hospital_name']),'hospital',txt(r['address']),lat,lon,rid,ok,txt(r['phone']))
            self.exec("""INSERT INTO core.hospital(facility_id,source_hospital_id,emergency_beds_source_text,ambulance_source_text,available_24_7_source_text) VALUES(%s,%s,%s,%s,%s)
              ON CONFLICT(facility_id) DO UPDATE SET emergency_beds_source_text=EXCLUDED.emergency_beds_source_text,ambulance_source_text=EXCLUDED.ambulance_source_text,available_24_7_source_text=EXCLUDED.available_24_7_source_text""",(fid,txt(r['id']),txt(r['emergency_beds']),txt(r['ambulance_available']),txt(r['available_24_7'])))
            self.s.imported['core.hospital']+=1
    def police(self, rows):
        org=self.seed_org('POLICE','Kasaragod Police')
        for rid,n,r in rows:
            lat,lon,ok=self.coordinates(rid,'police',n,r['latitude'],r['longitude'],'latitude/longitude')
            fid=self.facility(org,txt(r['id']),txt(r['station_name']),'police_station',txt(r['address']),lat,lon,rid,ok,txt(r['phone']))
            self.exec("INSERT INTO core.police_station(facility_id,source_station_id,station_type) VALUES(%s,%s,%s) ON CONFLICT(facility_id) DO UPDATE SET station_type=EXCLUDED.station_type",(fid,txt(r['id']),txt(r['station_type'])))
            self.s.imported['core.police_station']+=1
    def camps(self, rows):
        org=self.seed_org('DEOC','Kasaragod DEOC')
        for rid,n,r in rows:
            lat,lon,district_ok=self.coordinates(rid,'camps',n,r['Y'],r['X'],'Y/X')
            village=self.unique_village(txt(r['Village']))
            if village is None:
                self.issue(rid,'Village','VILLAGE_NOT_UNAMBIGUOUS',txt(r['Village'])); self.s.flag('camps',n,'VILLAGE_NOT_UNAMBIGUOUS',txt(r['Village']))
            fid=self.facility(org,txt(r['Sl.No']),txt(r['Camp']),'relief_camp',f"Village: {txt(r['Village'])}",lat,lon,rid,district_ok,village_id=village)
            cap, toilets=integer(r['Capacity']),integer(r['Toilets'])
            if txt(r['Capacity']) and cap is None: self.issue(rid,'Capacity','NON_NUMERIC_VALUE',txt(r['Capacity'])); self.s.flag('camps',n,'NON_NUMERIC_CAPACITY',txt(r['Sl.No']))
            cid=self.one("""INSERT INTO relief.camp(facility_id,source_serial,camp_type_source_text,ownership_source_text,capacity_source_text,capacity_people,toilets_source_text,toilet_count,disabled_friendly_source_text)
              VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(source_serial) DO UPDATE SET facility_id=EXCLUDED.facility_id,camp_type_source_text=EXCLUDED.camp_type_source_text,ownership_source_text=EXCLUDED.ownership_source_text,capacity_source_text=EXCLUDED.capacity_source_text,capacity_people=EXCLUDED.capacity_people,toilets_source_text=EXCLUDED.toilets_source_text,toilet_count=EXCLUDED.toilet_count,disabled_friendly_source_text=EXCLUDED.disabled_friendly_source_text RETURNING camp_id""",(fid,txt(r['Sl.No']),txt(r['Type']),txt(r['Ownership']),txt(r['Capacity']),cap,txt(r['Toilets']),toilets,txt(r['DisabledFriendly'])))
            self.entity_source(rid,'relief.camp',cid); self.s.imported['relief.camp']+=1
    def boats(self, rows):
        for rid,n,r in rows:
            cap=integer(r['Maximun Capacity'])
            if cap is None: self.issue(rid,'Maximun Capacity','NON_NUMERIC_VALUE','Invalid boat capacity','error'); self.s.flag('boats',n,'NON_NUMERIC_CAPACITY','Invalid boat capacity'); continue
            bid=self.one("""INSERT INTO asset.boat(source_serial,boat_type,propulsion_source_text,ownership_type,max_capacity,police_station_limit_source_text)
              VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(source_serial) DO UPDATE SET boat_type=EXCLUDED.boat_type,propulsion_source_text=EXCLUDED.propulsion_source_text,ownership_type=EXCLUDED.ownership_type,max_capacity=EXCLUDED.max_capacity,police_station_limit_source_text=EXCLUDED.police_station_limit_source_text RETURNING boat_id""",(txt(r['Sl. No.']),txt(r['Type']) or None,txt(r['Mechanised/Other']),txt(r['Ownership']),cap,txt(r['Police Station Limit']) or None))
            station_link = self.one('SELECT police_station_id FROM asset.boat WHERE boat_id=%s', (bid,))
            if station_link is None and txt(r['Police Station Limit']):
                self.issue(rid,'Police Station Limit','UNRESOLVED_POLICE_LIMIT','Station mapping requires review')
                self.s.flag('boats',n,'UNRESOLVED_POLICE_LIMIT','Station mapping requires review')
            elif station_link is None:
                self.issue(rid,'Police Station Limit','MISSING_POLICE_LIMIT','Station limit not supplied')
                self.s.flag('boats',n,'MISSING_POLICE_LIMIT','Station limit not supplied')
            for role,name,address,phone in [('owner',r['Name of the owner'],r['Address of the owner'],r['Contact of owner']),('proprietor',r['Name of proprietor'],r['Address of proprietor'],r['Contact of proprietor'])]:
                self.exec("""INSERT INTO secure.boat_party(boat_id,party_role,name,address,phone) VALUES(%s,%s,%s,%s,%s)
                  ON CONFLICT(boat_id,party_role) DO UPDATE SET name=EXCLUDED.name,address=EXCLUDED.address,phone=EXCLUDED.phone""",(bid,role,txt(name) or None,txt(address) or None,txt(phone) or None))
            self.entity_source(rid,'asset.boat',bid); self.s.imported['asset.boat']+=1
    def resources(self, rows):
        category=self.one("""INSERT INTO ref.resource_category(code,name,asset_kind) VALUES('IMPORTED_RESOURCE','Imported resource','equipment')
          ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name RETURNING resource_category_id""")
        for rid,n,r in rows:
            name, location, raw = txt(r['resource_name']), txt(r['source_location']), txt(r['quantity'])
            definition=self.one("""INSERT INTO asset.resource_definition(resource_category_id,name) VALUES(%s,%s)
              ON CONFLICT(resource_category_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING resource_definition_id""",(category,name))
            with self.conn.cursor() as cur:
                cur.execute("SELECT facility_id FROM core.facility WHERE source_identifier=%s",(location,)); facilities=cur.fetchall()
            if len(facilities) != 1:
                self.entity_source(rid,'asset.resource_definition',definition)
                self.issue(rid,'source_location','FACILITY_NOT_UNAMBIGUOUS',location)
                self.s.flag('resources',n,'FACILITY_NOT_UNAMBIGUOUS',location); continue
            match=re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(.*?)\s*',raw)
            quantity=Decimal(match.group(1)) if match else None; unit=match.group(2) or None if match else None
            if quantity is None:
                self.issue(rid,'quantity','NON_NUMERIC_QUANTITY',raw); self.s.flag('resources',n,'NON_NUMERIC_QUANTITY',raw)
            stock=self.one("""INSERT INTO asset.resource_stock(facility_id,resource_definition_id,source_identifier,baseline_quantity,unit_code,quantity_source_text)
              VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(facility_id,source_identifier) DO UPDATE SET resource_definition_id=EXCLUDED.resource_definition_id,baseline_quantity=EXCLUDED.baseline_quantity,unit_code=EXCLUDED.unit_code,quantity_source_text=EXCLUDED.quantity_source_text RETURNING resource_stock_id""",(facilities[0][0],definition,str(rid),quantity,unit,raw))
            self.entity_source(rid,'asset.resource_stock',stock); self.s.imported['asset.resource_stock']+=1

def write_summary(summary, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({'source_rows':summary.files,'imported_records':summary.imported,'review_required':summary.review,'missing_optional_sources':summary.missing}, default=dict, indent=2)+"\n")

def main():
    p=argparse.ArgumentParser(); p.add_argument('--database-url',default=os.getenv('DATABASE_URL')); p.add_argument('--report',type=Path,default=ROOT/'reports'/'import-summary.json'); args=p.parse_args()
    if not args.database_url: p.error('DATABASE_URL or --database-url is required')
    summary=Summary()
    with psycopg.connect(args.database_url) as conn:
      with conn.transaction():
        imp=Importer(conn,summary); batch=imp.one("INSERT INTO ingest.import_batch(status,tool_version) VALUES('running','csv-v1') RETURNING import_batch_id")
        for ds in DATASETS:
            path=RAW/ds.filename
            if not path.exists():
                if ds.required: raise FileNotFoundError(path)
                summary.missing.append(ds.filename); continue
            rows=imp.stage(batch,ds,path)
            if rows:
                getattr(imp,ds.loader)(rows)
                imp.exec("""UPDATE ingest.source_row sr SET validation_status = CASE
                    WHEN EXISTS (SELECT 1 FROM ingest.import_issue i WHERE i.source_row_id=sr.source_row_id AND i.resolved_at IS NULL)
                    THEN 'review_required' ELSE 'valid' END WHERE sr.source_row_id=ANY(%s::uuid[])""", ([item[0] for item in rows],))
        imp.exec("UPDATE ingest.import_batch SET status=%s,completed_at=now() WHERE import_batch_id=%s",('review_required' if summary.review or summary.missing else 'completed',batch))
    write_summary(summary,args.report)
    print(json.dumps({'report':str(args.report),'imported':summary.imported,'review_required':len(summary.review),'missing_optional':summary.missing},default=dict))
if __name__ == '__main__':
    try: main()
    except psycopg.Error as exc:
        print(f'import failed: database error (SQLSTATE {exc.sqlstate or "unknown"}); details withheld', file=sys.stderr); sys.exit(1)
    except Exception as exc:
        print(f'import failed: {type(exc).__name__}; details withheld', file=sys.stderr); sys.exit(1)
