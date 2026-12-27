"""Create local-only random credentials; never print their values."""
import json, os, secrets
from pathlib import Path
root=Path(__file__).resolve().parent/'private'
root.mkdir(mode=0o700, exist_ok=True)
roles=[('ADMIN',None),('CITIZEN',None),('DEOC_COORDINATOR',None),('DISTRICT_COLLECTOR',None),('FIRE_RESCUE','FIRE_RESCUE'),('POLICE','POLICE'),('HEALTH','HEALTH'),('LOCAL_AUTHORITY','LOCAL_AUTHORITY')]
admin=secrets.token_urlsafe(32); backend=secrets.token_urlsafe(32)
accounts=[{'role':r,'department':d,'email':f'{r.lower()}@example.invalid','password':secrets.token_urlsafe(24)} for r,d in roles]
files={'stack.env':f'SYNTHETIC_DB_ADMIN_PASSWORD={admin}\nBACKEND_DB_PASSWORD={backend}\nJWT_ACCESS_SECRET={secrets.token_urlsafe(48)}\nJWT_REFRESH_SECRET={secrets.token_urlsafe(48)}\n',
       'backend.pgpass':f'db:5432:resqksd_synthetic:resqksd_backend_login:{backend}\n',
       'accounts.json':json.dumps(accounts,indent=2)+'\n'}
if any((root/name).exists() for name in files): raise SystemExit('Credential files already exist; no changes made. Preserve them unless resetting the volume.')
for name,value in files.items():
 fd=os.open(root/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'w',encoding='utf-8') as f:f.write(value)
print('Local synthetic credentials created in portable/private/. Open accounts.json privately to view test logins.')
