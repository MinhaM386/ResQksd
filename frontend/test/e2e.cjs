const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {chromium}=require('playwright-core');
const {Client}=require('../../backend/node_modules/pg');
let phase='setup';

async function main(){
 const socket=process.env.RESQKSD_TEST_SOCKET;
 if(!socket?.startsWith('/private/tmp/resqksd-integration.')) throw new Error('Refusing non-test database socket');
 const db=new Client({host:socket,port:55439,database:'resqksd_backend_test_v2',user:'nihalnaushad'});
 await db.connect();
 const dataDir=(await db.query("SELECT current_setting('data_directory') AS path")).rows[0].path;
 assert.equal(dataDir,socket+'/pgdata');
 const password=`Synthetic-${crypto.randomBytes(24).toString('hex')}`;
 const adminEmail=`ui-admin-${crypto.randomUUID()}@example.invalid`;
 const fieldEmail=`ui-field-${crypto.randomUUID()}@example.invalid`;
 const citizenEmail=`ui-citizen-${crypto.randomUUID()}@example.invalid`;
 const backend='http://127.0.0.1:35439/api/v1';
 async function create(email){
  const r=await fetch(backend+'/auth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,displayName:'Synthetic Browser Test',password})});
  assert.equal(r.status,201);return (await r.json()).data.id;
 }
 const adminId=await create(adminEmail),fieldId=await create(fieldEmail);
 await db.query("INSERT INTO iam.user_role(user_id,role_id) SELECT $1,role_id FROM ref.role WHERE code='ADMIN'",[adminId]);
 await db.query("INSERT INTO iam.user_role(user_id,role_id) SELECT $1,role_id FROM ref.role WHERE code='FIRE_RESCUE'",[fieldId]);
 await db.query("INSERT INTO iam.user_department(user_id,department_id) SELECT $1,department_id FROM ref.department WHERE code='FIRE_RESCUE'",[fieldId]);
 const vehicle=(await db.query('SELECT vehicle_id FROM asset.vehicle ORDER BY vehicle_id LIMIT 1')).rows[0].vehicle_id;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 async function signIn(email){
   await page.getByLabel('Email',{exact:true}).fill(email);
   await page.getByLabel('Password',{exact:true}).fill(password);
   await page.getByRole('button',{name:'Sign in securely'}).click();
   await page.getByRole('heading',{name:'Operations overview'}).waitFor();
 }
 async function signOut(){await page.getByTitle('Sign out').click();await page.getByRole('heading',{name:'Welcome back'}).waitFor();}
 try{
  phase='citizen registration';
  await page.goto('http://127.0.0.1:35173/',{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Create a citizen account'}).click();
  await page.getByLabel('Display name').fill('Synthetic Citizen');
  await page.getByLabel('Email',{exact:true}).fill(citizenEmail);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Create account'}).click();
  await page.getByRole('heading',{name:'Operations overview'}).waitFor();
  phase='citizen incident report';
  await page.getByRole('button',{name:'Incidents',exact:true}).click();
  phase='incident category';
  const reportForm=page.locator('form').filter({has:page.getByRole('button',{name:'Submit report'})});
  await reportForm.locator('select').nth(0).selectOption({index:1});
  phase='incident fields';
  await reportForm.locator('select').nth(1).selectOption('high');
  await page.getByLabel('Description').fill('Synthetic browser incident');
  await page.getByLabel('Latitude',{exact:true}).fill('12.5');
  await page.getByLabel('Longitude',{exact:true}).fill('75');
  await page.getByRole('button',{name:'Submit report'}).click();
  phase='incident submission result';
  await page.getByText('Incident submitted for verification.').waitFor();
  const incident=(await db.query("SELECT i.incident_id FROM incident.report i JOIN iam.user_account u ON u.user_id=i.reporter_user_id WHERE u.email=$1 ORDER BY i.reported_at DESC LIMIT 1",[citizenEmail])).rows[0].incident_id;
  phase='administrator verification';
  await signOut();await signIn(adminEmail);
  await page.getByRole('button',{name:'Incidents',exact:true}).click();
  const card=page.locator('.live-incident').filter({hasText:incident});
  await card.getByRole('button',{name:'View report'}).click();
  await card.getByText('Synthetic browser incident').waitFor();
  await card.getByRole('button',{name:'Verify',exact:true}).click();
  await card.getByRole('button',{name:'Activate',exact:true}).click();
  await card.getByRole('button',{name:'Start response'}).click();
  phase='resource availability and assignment';
  await page.getByRole('button',{name:'Resources',exact:true}).click();
  const unit=page.locator('.live-row').filter({hasText:'Synthetic'}).first();
  await unit.getByRole('button',{name:'Report available'}).click();
  await page.getByText('Saved successfully.').waitFor();
  await page.getByRole('button',{name:'Dispatches',exact:true}).click();
  const dispatchForm=page.locator('form').filter({has:page.getByRole('button',{name:'Approve assignment'})});
  await dispatchForm.locator('select').nth(0).selectOption(incident);
  await dispatchForm.locator('select').nth(1).selectOption(vehicle);
  await page.getByRole('button',{name:'Approve assignment'}).click();
  await page.getByText('Saved successfully.').waitFor();
  const assignment=(await db.query('SELECT a.assignment_id FROM response.dispatch_assignment a JOIN response.dispatch d USING(dispatch_id) WHERE d.incident_id=$1 ORDER BY a.assigned_at DESC LIMIT 1',[incident])).rows[0].assignment_id;
  phase='field response and notifications';
  await signOut();await signIn(fieldEmail);
  await page.locator('nav').getByRole('button',{name:/Notifications/}).click();
  await page.getByText('assignment.created',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:'Dispatches',exact:true}).click();
  const task=page.locator('.live-assignment').filter({hasText:assignment});
  await task.getByRole('button',{name:'Accept'}).click();
  await task.getByRole('button',{name:'En route'}).click();
  await task.getByPlaceholder('Field progress report').fill('Synthetic progress');
  await task.getByRole('button',{name:'Send update'}).click();
  await task.getByRole('button',{name:'On scene'}).click();
  await task.getByRole('button',{name:'Release'}).click();
  phase='resolution and map';
  await signOut();await signIn(adminEmail);
  await page.getByRole('button',{name:'Incidents',exact:true}).click();
  const finalCard=page.locator('.live-incident').filter({hasText:incident});
  await finalCard.getByRole('button',{name:'View report'}).click();
  await finalCard.getByRole('button',{name:'Resolve'}).click();
  await finalCard.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'District map',exact:true}).click();
  await page.locator('.live-map circle').first().waitFor();
  await page.screenshot({path:'/private/tmp/resqksd-integration.TYsTl8V4/frontend-map.png'});
  assert.deepEqual(errors,[]);
  await signOut();
  console.log('Frontend synthetic workflow passed: registration, report, verification, assignment, field progress, notification, resolution, map and logout.');
 } catch(error) {
  await page.screenshot({path:'/private/tmp/resqksd-integration.TYsTl8V4/frontend-failure.png'});
  console.error('Visible headings:',await page.locator('h1,h2').allTextContents());
  console.error('Visible API errors:',await page.locator('[role="alert"]').allTextContents());
  console.error('Category controls/options:',await page.getByLabel('Category',{exact:true}).count(),await page.getByLabel('Category',{exact:true}).locator('option').count().catch(()=>0));
  throw error;
 } finally { await browser.close();await db.end(); }
}
main().catch(error=>{console.error(`Frontend synthetic workflow failed during ${phase} (${error.name}).`);process.exitCode=1;});
