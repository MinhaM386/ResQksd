require('reflect-metadata');
const assert=require('node:assert/strict');
const {Test}=require('@nestjs/testing');
const {ValidationPipe,VersioningType,NotFoundException,UnauthorizedException}=require('@nestjs/common');
const {RoutingController}=require('../dist/routing/routing.controller');
const {RoutingService}=require('../dist/routing/routing.service');
const {AuthGuard,RolesGuard}=require('../dist/auth/auth.guard');
const {AuthService}=require('../dist/auth/auth.service');
const {Database}=require('../dist/database');
const {OperationsService}=require('../dist/operations/operations.service');
const facility='11111111-1111-4111-8111-111111111111',incident='22222222-2222-4222-8222-222222222222',hidden='33333333-3333-4333-8333-333333333333';
async function main(){
 const module=await Test.createTestingModule({controllers:[RoutingController],providers:[RoutingService,AuthGuard,RolesGuard,
  {provide:AuthService,useValue:{authenticate:async token=>{if(!['synthetic','outsider'].includes(token))throw new UnauthorizedException();return {id:'synthetic',roles:[token==='synthetic'?'CITIZEN':'UNKNOWN']}}}},
  {provide:Database,useValue:{query:async(_sql,[id])=>({rows:id===facility?[{lon:74.9869,lat:12.4996}]:[]})}},
  {provide:OperationsService,useValue:{incident:async(_actor,id)=>{if(id!==incident)throw new NotFoundException();return {data:{location:{type:'Point',coordinates:[75.09,12.31]}}}}}}
 ]}).compile();
 const app=module.createNestApplication({logger:false});app.setGlobalPrefix('api');app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
 await app.listen(0,'127.0.0.1');const base=`http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/routing`;
 async function post(path,body,authenticated=true){return fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...(authenticated?{authorization:'Bearer synthetic'}:{})},body:JSON.stringify(body)});}
 try{
  if(process.argv.includes('--expect-down')){const down=await post('/route',{facilityId:facility,incidentId:incident});assert.equal(down.status,503);console.log('Unavailable routing engine returns HTTP 503.');return;}
  assert.equal((await post('/route',{facilityId:facility,incidentId:incident},false)).status,401);
  const forbidden=await fetch(base+'/route',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer outsider'},body:JSON.stringify({facilityId:facility,incidentId:incident})});assert.equal(forbidden.status,403);
  assert.equal((await post('/route',{facilityId:facility,incidentId:hidden})).status,404);
  assert.equal((await post('/route',{facilityId:facility,destination:{latitude:91,longitude:75}})).status,400);
  assert.equal((await post('/route',{facilityId:facility,incidentId:incident,destination:{latitude:12,longitude:75}})).status,400);
  const route=await post('/route',{facilityId:facility,incidentId:incident});assert.equal(route.status,201);const data=(await route.json()).data;assert.equal(data.geometry.type,'LineString');assert.ok(data.distanceMetres>0);
  const matrix=await post('/matrix',{facilityIds:[facility],incidentId:incident});assert.equal(matrix.status,201);assert.ok((await matrix.json()).data.results[0].distanceMetres>0);
  const far=await post('/route',{facilityId:facility,destination:{latitude:0,longitude:0}});assert.equal(far.status,422);
  console.log('Routing HTTP integration passed: auth, visibility, validation, route, matrix and snap limit.');
 }finally{await app.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
