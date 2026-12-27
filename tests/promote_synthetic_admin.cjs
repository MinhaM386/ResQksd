// Manual test helper: promotes an already registered synthetic account only in
// the dedicated temporary cluster. It never accepts or stores a password.
const {Client}=require('../backend/node_modules/pg');
const readline=require('node:readline/promises');
const socket='/private/tmp/resqksd-integration.TYsTl8V4';
const database='resqksd_phase5c_test';
async function main(){
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 const email=(await rl.question('Registered synthetic email (must end in @example.invalid): ')).trim().toLowerCase();rl.close();
 if(!/^[a-z0-9._%+-]+@example\.invalid$/.test(email)) throw new Error('Use an @example.invalid synthetic account.');
 const db=new Client({host:socket,port:55439,database,user:'nihalnaushad'});
 await db.connect();
 try {
  const check=await db.query("SELECT current_database() AS db,current_setting('data_directory') AS dir,inet_server_port() AS port");
  if(check.rows[0].db!==database || check.rows[0].dir!==socket+'/pgdata' || check.rows[0].port!==null) throw new Error('Isolated test cluster verification failed.');
  const result=await db.query("INSERT INTO iam.user_role(user_id,role_id) SELECT u.user_id,r.role_id FROM iam.user_account u CROSS JOIN ref.role r WHERE lower(u.email)=$1 AND r.code='ADMIN' ON CONFLICT DO NOTHING RETURNING user_id",[email]);
  if(result.rowCount!==1) throw new Error('Account not found or already an administrator.');
  console.log('Synthetic administrator role assigned. Sign in on the test frontend.');
 } finally {await db.end()}
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
