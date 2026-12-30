require('reflect-metadata');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {Test}=require('@nestjs/testing');
const {VersioningType,UnauthorizedException,ServiceUnavailableException}=require('@nestjs/common');
const {Database}=require('../dist/database');
const {AuthService}=require('../dist/auth/auth.service');
const {AuthGuard,RolesGuard}=require('../dist/auth/auth.guard');
const {OperationsService}=require('../dist/operations/operations.service');
const {RoutingService}=require('../dist/routing/routing.service');
const {RecommendationsService}=require('../dist/recommendations/recommendations.service');
const {RecommendationsController}=require('../dist/recommendations/recommendations.controller');
const incident='70000000-0000-4000-8000-000000000001';
const ids={admin:'30000000-0000-4000-8000-000000000001',fire:'30000000-0000-4000-8000-000000000002',other:'30000000-0000-4000-8000-000000000003'};
async function main(){
 const socket=process.env.RESQKSD_REC_TEST_SOCKET;
 const database=process.env.RESQKSD_REC_TEST_DB||'resqksd_rec_test';
 assert.match(database,/^resqksd_rec_test(?:_[0-9]+)?$/,'Refusing a non-synthetic database');
 assert.ok(socket&&/^\/private\/tmp\/resqksd-rec\.[A-Za-z0-9]+$/.test(socket),'Refusing a non-synthetic socket');
 assert.equal(fs.realpathSync(socket),socket,'Refusing redirected test directory');
 const client=new Client({host:socket,port:56471,database,user:process.env.USER});await client.connect();
 let app;
 try{
  const identity=await client.query("SELECT current_database() AS db,current_setting('data_directory') AS dir,inet_server_addr() AS server");
  assert.equal(identity.rows[0].db,database);assert.equal(identity.rows[0].dir,path.join(socket,'pgdata'));assert.equal(identity.rows[0].server,null);
  await client.query(fs.readFileSync(path.join(__dirname,'fixtures/recommendations.sql'),'utf8'));
  await client.query('SET default_transaction_read_only=on');assert.equal((await client.query('SHOW default_transaction_read_only')).rows[0].default_transaction_read_only,'on');
  let queryCount=0,routeDown=false;
  const db={query:async(sql,params)=>{assert.match(sql.trim(),/^(SELECT|WITH)\b/i,'Only reads are allowed');queryCount++;return client.query(sql,params)},transaction:async fn=>fn({query:async(sql,params)=>{assert.match(sql.trim(),/^SELECT\b/i,'Only reads are allowed');queryCount++;return client.query(sql,params)}})};
  const auth={authenticate:async token=>{if(token==='admin')return {id:ids.admin,roles:['ADMIN']};if(token==='fire')return {id:ids.fire,roles:['FIRE_RESCUE']};if(token==='other')return {id:ids.other,roles:['POLICE']};if(token==='citizen')return {id:ids.other,roles:['CITIZEN']};throw new UnauthorizedException()}};
  const routing={matrix:async(_actor,dto)=>{if(routeDown)throw new ServiceUnavailableException();const fast=dto.facilityIds[0].endsWith('000001');return {data:{results:[{distanceMetres:fast?500:900,durationSeconds:fast?60:120}]}}}};
  const module=await Test.createTestingModule({controllers:[RecommendationsController],providers:[RecommendationsService,OperationsService,AuthGuard,RolesGuard,{provide:Database,useValue:db},{provide:AuthService,useValue:auth},{provide:RoutingService,useValue:routing},{provide:require('../dist/communications/communications.service').CommunicationsService,useValue:{}}]}).compile();
  app=module.createNestApplication({logger:false});app.setGlobalPrefix('api');app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});await app.listen(0,'127.0.0.1');
  const url=`http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/incidents/${incident}/recommendations`;
  async function get(token){return fetch(url,{headers:token?{authorization:`Bearer ${token}`}:{}})}
  assert.equal((await get()).status,401);assert.equal((await get('citizen')).status,403);assert.equal((await get('other')).status,404);
  const response=await get('admin');assert.equal(response.status,200);const result=(await response.json()).data;
  assert.deepEqual(result.recommendations.map(x=>x.id),['90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000009']);
  assert.deepEqual([...new Set(result.recommendations.map(x=>x.department.code))].sort(),['FIRE_RESCUE','HEALTH']);
  const all=[...result.recommendations,...result.requiresReview];
  for(const suffix of ['004','005','007'])assert.ok(!all.some(x=>x.id.endsWith(suffix)),'Unavailable, assigned and unfit units must be excluded');
  assert.equal(all.find(x=>x.id.endsWith('003')&&x.kind==='vehicle').availability.state,'stale');
  assert.equal(all.find(x=>x.id.endsWith('008')&&x.kind==='vehicle').availability.state,'stale');
  assert.equal(all.find(x=>x.id.endsWith('006')&&x.kind==='vehicle').availability.state,'unknown');
  assert.equal(all.find(x=>x.kind==='boat').route.status,'missing_location');assert.equal(all.find(x=>x.kind==='stock').suitability.state,'unknown');
  const field=(await (await get('fire')).json()).data;assert.ok([...field.recommendations,...field.requiresReview].every(x=>x.department.code==='FIRE_RESCUE'));
  routeDown=true;const unavailable=(await (await get('admin')).json()).data;assert.equal(unavailable.recommendations.length,0);assert.ok(unavailable.requiresReview.some(x=>x.route.status==='unavailable'));assert.ok(queryCount>0);
  console.log('Synthetic PostgreSQL + HTTP integration passed: role scope, visibility, ranking, exclusions, unknown/stale, missing locations and routing failure.');
 }finally{if(app)await app.close();await client.end()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
