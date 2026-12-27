// Creates fictional users and scenarios only in the dedicated Compose database.
const fs=require('node:fs');
const {Client}=require('pg');
const {hashPassword}=require('./dist/auth/password');
async function main(){
 const accounts=JSON.parse(fs.readFileSync('/run/synthetic/accounts.json','utf8'));
 const db=new Client({host:'db',port:5432,database:'resqksd_synthetic',user:'synthetic_admin',password:process.env.SYNTHETIC_DB_ADMIN_PASSWORD});
 await db.connect();
 try{
  const identity=await db.query("SELECT current_database() AS db,current_user AS name");
  if(identity.rows[0].db!=='resqksd_synthetic'||identity.rows[0].name!=='synthetic_admin') throw Error('Refusing non-synthetic target');
  await db.query('BEGIN');
  for(const account of accounts){
   const exists=await db.query('SELECT user_id FROM iam.user_account WHERE email=$1',[account.email]);
   if(exists.rowCount) continue;
   const user=(await db.query('INSERT INTO iam.user_account(email,display_name) VALUES($1,$2) RETURNING user_id',[account.email,`Synthetic ${account.role}`])).rows[0].user_id;
   await db.query('INSERT INTO iam.local_credential(user_id,password_hash) VALUES($1,$2)',[user,await hashPassword(account.password)]);
   await db.query('INSERT INTO iam.user_role(user_id,role_id) SELECT $1,role_id FROM ref.role WHERE code=$2',[user,account.role]);
   if(account.department) await db.query('INSERT INTO iam.user_department(user_id,department_id) SELECT $1,department_id FROM ref.department WHERE code=$2',[user,account.department]);
  }
  const exists=await db.query("SELECT 1 FROM incident.report WHERE description='Synthetic training incident: awaiting review'");
  if(!exists.rowCount){
   const citizen=(await db.query("SELECT user_id FROM iam.user_account WHERE email='citizen@example.invalid'")).rows[0].user_id;
   const loc=(await db.query("INSERT INTO core.location(address_text,geog) VALUES('Synthetic training location',ST_SetSRID(ST_MakePoint(75.04,12.54),4326)::geography) RETURNING location_id")).rows[0].location_id;
   const incident=(await db.query("INSERT INTO incident.report(reporter_user_id,category_id,location_id,description,severity) SELECT $1,incident_category_id,$2,'Synthetic training incident: awaiting review','moderate' FROM ref.incident_category WHERE code='FLOOD' RETURNING incident_id",[citizen,loc])).rows[0].incident_id;
   await db.query("INSERT INTO incident.status_history(incident_id,to_status,changed_by) VALUES($1,'reported',$2)",[incident,citizen]);
  }
  const active=await db.query("SELECT 1 FROM incident.report WHERE description='Synthetic training incident: verified active'");
  if(!active.rowCount){
   const citizen=(await db.query("SELECT user_id FROM iam.user_account WHERE email='citizen@example.invalid'")).rows[0].user_id;
   const coordinator=(await db.query("SELECT user_id FROM iam.user_account WHERE email='deoc_coordinator@example.invalid'")).rows[0].user_id;
   const loc=(await db.query("INSERT INTO core.location(address_text,geog) VALUES('Synthetic training location',ST_SetSRID(ST_MakePoint(75.05,12.55),4326)::geography) RETURNING location_id")).rows[0].location_id;
   const incident=(await db.query("INSERT INTO incident.report(reporter_user_id,category_id,location_id,description,severity,verification_status,current_status,verified_by,verified_at) SELECT $1,incident_category_id,$2,'Synthetic training incident: verified active','high','verified','active',$3,now() FROM ref.incident_category WHERE code='FIRE' RETURNING incident_id",[citizen,loc,coordinator])).rows[0].incident_id;
   await db.query("INSERT INTO incident.status_history(incident_id,to_status,changed_by) VALUES($1,'active',$2)",[incident,coordinator]);
  }
  await db.query('COMMIT'); console.log('Synthetic accounts and training scenario initialized.');
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{await db.end()}
}
main().catch(e=>{console.error('Synthetic setup failed:',e.message);process.exitCode=1});
