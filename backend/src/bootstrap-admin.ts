import 'reflect-metadata';
import { Database } from './database';
import { hashPassword } from './auth/password';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { isEmail } from 'class-validator';

// Manual one-time provisioning. Credentials are entered interactively, never in arguments.
async function hidden(prompt:string):Promise<string> {
  if (!stdin.isTTY) throw new Error('An interactive terminal is required');
  stdout.write(prompt); stdin.setRawMode(true); stdin.resume();
  return new Promise((resolve,reject) => {
    let value='';
    const onData=(chunk:Buffer) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') { cleanup(); reject(new Error('Cancelled')); return; }
        if (char === '\r' || char === '\n') { cleanup(); stdout.write('\n'); resolve(value); return; }
        if (char === '\u007f') value=value.slice(0,-1); else value+=char;
      }
    };
    function cleanup() { stdin.off('data',onData); stdin.setRawMode(false); stdin.pause(); }
    stdin.on('data',onData);
  });
}
async function main() {
  if (!stdin.isTTY) throw new Error('An interactive terminal is required');
  const rl=createInterface({input:stdin,output:stdout});
  const email=(await rl.question('Administrator email: ')).trim();
  const display=(await rl.question('Administrator display name: ')).trim(); rl.close();
  const password=await hidden('Administrator password (at least 12 characters): ');
  const confirm=await hidden('Repeat password: ');
  if (password.length<12 || password.length>256 || password!==confirm || !isEmail(email) || email.length>254 || !display || display.length>150) throw new Error('Invalid administrator details');
  const hash=await hashPassword(password); const db=new Database();
  try {
    await db.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(7832111)');
      const existing=await client.query("SELECT 1 FROM iam.user_role ur JOIN ref.role r USING(role_id) WHERE r.code='ADMIN' LIMIT 1");
      if (existing.rowCount) throw new Error('An administrator already exists');
      const user=await client.query<{user_id:string}>('INSERT INTO iam.user_account(email,display_name) VALUES ($1,$2) RETURNING user_id',[email,display]);
      await client.query('INSERT INTO iam.local_credential(user_id,password_hash) VALUES ($1,$2)',[user.rows[0].user_id,hash]);
      const role=await client.query("INSERT INTO iam.user_role(user_id,role_id) SELECT $1,role_id FROM ref.role WHERE code='ADMIN'",[user.rows[0].user_id]);
      if (role.rowCount!==1) throw new Error('Administrator role missing');
    });
    console.log('Administrator created.');
  } finally { await db.onModuleDestroy(); }
}
void main().catch(() => { console.error('Administrator provisioning failed; no credentials were printed.'); process.exitCode=1; });
