require('reflect-metadata');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe, VersioningType } = require('@nestjs/common');
const { AppModule } = require('../dist/app.module');
const { ApiExceptionFilter, ResponseEnvelope } = require('../dist/common');
const { Client } = require('pg');

async function main() {
  const target=new URL(process.env.DATABASE_URL || '');
  assert.ok(['/resqksd_import_test','/resqksd_backend_test','/resqksd_backend_test_v2','/resqksd_phase5c_test'].includes(target.pathname));
  assert.ok((target.searchParams.get('host') || '').startsWith('/private/tmp/resqksd-integration.'));
  const app=await NestFactory.create(AppModule,{logger:false});
  app.setGlobalPrefix('api'); app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});
  app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new ResponseEnvelope());
  await app.listen(0,'127.0.0.1');
  const base=`http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  const email=`synthetic-${crypto.randomUUID()}@example.invalid`;
  async function call(path,opts={}) {
    const res=await fetch(base+path,{...opts,headers:{'content-type':'application/json',...(opts.headers||{})}});
    const text=await res.text();return {status:res.status,body:text?JSON.parse(text):null};
  }
  try {
    assert.equal((await call('/health')).status,200);
    assert.equal((await call('/health/ready')).status,200);
    assert.equal((await call('/reference/facilities')).status,401);
    assert.equal((await call('/auth/register',{method:'POST',body:JSON.stringify({email,displayName:'Synthetic Test',password:'short',role:'ADMIN'})})).status,400);
    const registered=await call('/auth/register',{method:'POST',body:JSON.stringify({email,displayName:'Synthetic Test',password:'Synthetic-Test-Password-987'})});
    assert.equal(registered.status,201);
    assert.equal((await call('/auth/login',{method:'POST',body:JSON.stringify({email,password:'wrong-password'})})).status,401);
    const login=await call('/auth/login',{method:'POST',body:JSON.stringify({email,password:'Synthetic-Test-Password-987'})});
    assert.equal(login.status,200);
    const headers={authorization:`Bearer ${login.body.data.accessToken}`};
    assert.equal((await call('/auth/me',{headers})).status,200);
    assert.equal((await call('/auth/staff',{method:'POST',headers,body:JSON.stringify({email:'other@example.invalid',displayName:'Test',password:'Synthetic-Test-Password-987',role:'POLICE'})})).status,403);
    const facilities=await call('/reference/facilities?page=1&limit=2',{headers});
    assert.equal(facilities.status,200); assert.ok(facilities.body.data.length<=2);
    for (const kind of ['taluks','villages','administrative-areas','fire-stations','police-stations','hospitals','relief-camps','fire-vehicles','rescue-boats','facilities']) {
      const list=await call(`/reference/${kind}`,{headers}); assert.equal(list.status,200,kind);
      if (list.body.data.length) assert.equal((await call(`/reference/${kind}/${list.body.data[0].id}`,{headers})).status,200,kind+' detail');
    }
    const search=await call('/reference/fire-stations?search=Synthetic',{headers});
    assert.equal(search.status,200); assert.ok(search.body.data.length>0);
    const village=await call('/reference/villages',{headers});
    assert.equal((await call(`/reference/villages?talukId=${village.body.data[0].taluk_id}`,{headers})).body.meta.total,1);
    assert.equal((await call('/reference/facilities?limit=101',{headers})).status,400);
    assert.equal((await call('/reference/facilities-nearby?latitude=91&longitude=75&radiusMeters=1000',{headers})).status,400);
    const nearby=await call('/reference/facilities-nearby?latitude=12.5&longitude=75&radiusMeters=10000',{headers});
    assert.equal(nearby.status,200); assert.ok(nearby.body.data.length>0);
    const boats=await call('/reference/rescue-boats',{headers});
    assert.equal(boats.status,200); assert.ok(!JSON.stringify(boats.body).includes('Synthetic Owner'));
    assert.equal((await call('/reference/boat_party',{headers})).status,404);
    const admin=new Client({host:target.searchParams.get('host'),port:55439,database:target.pathname.slice(1),user:'nihalnaushad'});
    await admin.connect();
    let policeDepartment;
    try {
      await admin.query("INSERT INTO iam.user_role(user_id,role_id) SELECT $1,role_id FROM ref.role WHERE code='ADMIN'",[registered.body.data.id]);
      policeDepartment=(await admin.query("SELECT department_id FROM ref.department WHERE code='POLICE'")).rows[0].department_id;
    }
    finally { await admin.end(); }
    const staff=await call('/auth/staff',{method:'POST',headers,body:JSON.stringify({email:`staff-${crypto.randomUUID()}@example.invalid`,displayName:'Synthetic Staff',password:'Synthetic-Test-Password-987',role:'POLICE',departmentId:policeDepartment})});
    assert.equal(staff.status,201);
    const refresh=await call('/auth/refresh',{method:'POST',body:JSON.stringify({refreshToken:login.body.data.refreshToken})});
    assert.equal(refresh.status,200);
    assert.equal((await call('/auth/refresh',{method:'POST',body:JSON.stringify({refreshToken:login.body.data.refreshToken})})).status,401);
    assert.equal((await call('/auth/me',{headers})).status,401);
    assert.equal((await call('/auth/logout',{method:'POST',body:JSON.stringify({refreshToken:refresh.body.data.refreshToken})})).status,204);
    assert.equal((await call('/auth/me',{headers:{authorization:`Bearer ${refresh.body.data.accessToken}`}})).status,401);
    let throttled=false;
    for (let i=0;i<6;i++) {
      const attempt=await call('/auth/login',{method:'POST',body:JSON.stringify({email,password:'wrong-password'})});
      if (attempt.status===429) throttled=true;
    }
    assert.ok(throttled,'login endpoint must be rate limited');
    console.log('Integration passed: isolated readiness, auth, RBAC, validation, pagination, nearby, PII exclusion, refresh rotation and logout.');
  } finally { await app.close(); }
}
main().catch(error=>{console.error('Integration failed:',error.message); process.exitCode=1;});
