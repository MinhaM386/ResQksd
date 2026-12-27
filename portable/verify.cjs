// Synthetic end-to-end API check. Never point this at the main application.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.SYNTHETIC_TEST_URL||'http://127.0.0.1:3001/api/v1';
if(!/^http:\/\/127\.0\.0\.1:(3001|35517)\/api\/v1$/.test(base))throw Error('Refusing non-synthetic test URL');
const accounts=JSON.parse(fs.readFileSync('portable/private/accounts.json','utf8'));
async function req(path,method='GET',body,token){const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body)});const raw=await r.text();return {status:r.status,body:raw?JSON.parse(raw):null};}
async function main(){
 const tokens={},refreshTokens={};
 for(const a of accounts){let r;for(let attempt=0;attempt<6;attempt++){r=await req('/auth/login','POST',{email:a.email,password:a.password});if(r.status!==429)break;await new Promise(resolve=>setTimeout(resolve,15000));}assert.equal(r.status,200,`login ${a.role}`);tokens[a.role]=r.body.data.accessToken;refreshTokens[a.role]=r.body.data.refreshToken;const me=await req('/auth/me','GET',undefined,tokens[a.role]);assert.ok(me.body.data.roles.includes(a.role),`role ${a.role}`);assert.equal((await req('/dashboard','GET',undefined,tokens[a.role])).status,200,`dashboard ${a.role}`);assert.equal((await req('/notifications','GET',undefined,tokens[a.role])).status,200,`notifications ${a.role}`);if(a.role!=='ADMIN')assert.equal((await req('/reports/audit','GET',undefined,tokens[a.role])).status,403,`audit ${a.role}`);}
 const citizen=tokens.CITIZEN,admin=tokens.ADMIN,field=tokens.FIRE_RESCUE;
 const boats=(await req('/reference/rescue-boats','GET',undefined,admin)).body.data;assert.ok(boats.length);assert.ok(!boats.some(b=>Object.keys(b).some(k=>/^(owner_(name|phone|address)|proprietor|phone|address)/i.test(k))));
 const camps=(await req('/reference/relief-camps','GET',undefined,admin)).body.data;assert.ok(camps.length);assert.equal((await req(`/relief-camps/${camps[0].id}/status`,'POST',{status:'open',occupancyPeople:4},admin)).status,201);
 assert.equal((await req('/reports/audit','GET',undefined,citizen)).status,403);
 assert.equal((await req('/communications/messages','GET',undefined,citizen)).status,403);
 assert.equal((await req('/reports/audit','GET',undefined,admin)).status,200);
 const categories=(await req('/incident-categories','GET',undefined,citizen)).body.data;
 const created=await req('/incidents','POST',{categoryId:categories[0].id,description:'Synthetic portable verification incident',severity:'high',latitude:12.5,longitude:75},citizen);assert.equal(created.status,201);const incident=created.body.data.id;
 assert.equal((await req(`/incidents/${incident}/verification`,'PATCH',{verificationStatus:'verified'},citizen)).status,403);
 assert.equal((await req(`/incidents/${incident}/verification`,'PATCH',{verificationStatus:'verified'},admin)).status,200);
 assert.equal((await req(`/incidents/${incident}/status`,'PATCH',{status:'active'},admin)).status,200);
 const units=(await req('/resources/units?limit=100','GET',undefined,admin)).body.data;const unit=units.find(x=>x.kind==='vehicle'&&x.name==='Synthetic Fire Vehicle');assert.ok(unit);
 assert.equal((await req(`/resources/vehicles/${unit.id}/availability`,'POST',{status:'available'},field)).status,201);
 const dispatch=await req('/dispatches','POST',{incidentId:incident,departmentId:unit.department_id,vehicleId:unit.id},admin);assert.equal(dispatch.status,201);const assignment=dispatch.body.data.assignmentId;
 assert.equal((await req(`/assignments/${assignment}/accept`,'POST',{},tokens.POLICE)).status,403);
 assert.equal((await req(`/assignments/${assignment}/accept`,'POST',{},field)).status,201);
 assert.equal((await req(`/assignments/${assignment}/status`,'PATCH',{status:'en_route'},field)).status,200);
 assert.equal((await req(`/assignments/${assignment}/field-reports`,'POST',{body:'Synthetic progress update'},field)).status,201);
 assert.equal((await req(`/assignments/${assignment}/status`,'PATCH',{status:'released'},field)).status,200);
 assert.equal((await req(`/incidents/${incident}/status`,'PATCH',{status:'in_progress'},admin)).status,200);
 assert.equal((await req(`/incidents/${incident}/status`,'PATCH',{status:'resolved'},admin)).status,200);
 assert.equal((await req(`/incidents/${incident}/status`,'PATCH',{status:'closed'},admin)).status,200);
 assert.equal((await req('/auth/logout','POST',{refreshToken:refreshTokens.CITIZEN})).status,204);
 assert.equal((await req('/auth/me','GET',undefined,citizen)).status,401);
 console.log('Eight synthetic role logins, dashboards, audit access, boat privacy, relief, incident, dispatch, field progress, logout and resolution passed.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
