// Creates a local development config without displaying secrets. Never overwrites.
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const destination=path.join(root,'.env');
const credential=path.resolve(root,'../.credentials/resqksd_backend_login.pgpass');
if (!fs.existsSync(credential)) throw new Error('Backend password file is missing');
const template=fs.readFileSync(path.join(root,'.env.example'),'utf8');
const content=template.replace('/ABSOLUTE/PATH/TO/PRIVATE_BACKEND_PGPASS_FILE',credential)
  .replace('REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARACTERS',randomBytes(48).toString('base64url'))
  .replace('REPLACE_WITH_DIFFERENT_RANDOM_SECRET_AT_LEAST_32_CHARACTERS',randomBytes(48).toString('base64url'));
fs.writeFileSync(destination,content,{mode:0o600,flag:'wx'});
console.log('Private local backend configuration created.');
