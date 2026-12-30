const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');

async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});page.setDefaultTimeout(10000);let role='ADMIN',assignments=0,routeDown=true,recommendationMode='normal';const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const incident={id:'synthetic-incident',severity:'high',verification_status:'verified',current_status:'active',category_id:'fire',description:'Synthetic report',location:{type:'Point',coordinates:[75.09,12.31]}};
  const candidate={id:'synthetic-vehicle',kind:'vehicle',name:'Synthetic tender',rank:1,originFacilityId:'facility',department:{id:'department',code:'FIRE_RESCUE'},availability:{state:'fresh',reportedStatus:'available',reportedAt:new Date().toISOString(),availableQuantity:null,unitCode:null},suitability:{capabilityVerified:false,basis:'Type label match'},route:{status:'routed',distanceMetres:12000,durationSeconds:1200},reasons:['Recorded type; verify capability.','Manual approval required.']};
  const stale={...candidate,id:'stale-resource',rank:undefined,name:'Stale unit',availability:{...candidate.availability,state:'stale'},route:{status:'unavailable',distanceMetres:null,durationSeconds:null}};
  const expired={...candidate,id:'expired-resource',rank:undefined,name:'Expired unit',availability:{...candidate.availability,reportedAt:new Date(Date.now()-7200000).toISOString()}};
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
  await page.route('**/api/v1/**',async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;let data=[];let meta;
   if(path==='/api/v1/auth/login'){role=request.postDataJSON().email.startsWith('citizen')?'CITIZEN':'ADMIN';data={accessToken:'synthetic-token',refreshToken:'synthetic-refresh'}}
   else if(path==='/api/v1/auth/me')data={id:'synthetic-user',roles:[role]};
   else if(path==='/api/v1/dashboard')data={};
   else if(path==='/api/v1/incidents')data=[incident];
   else if(path==='/api/v1/incidents/synthetic-incident')data=incident;
   else if(path==='/api/v1/incidents/synthetic-incident/history')data=[];
   else if(path==='/api/v1/incidents/synthetic-incident/recommendations'){if(recommendationMode==='error')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Recommendation service unavailable'}})});data={recommendations:recommendationMode==='empty'?[]:[candidate],requiresReview:recommendationMode==='empty'?[]:[stale,expired],meta:{asOf:new Date().toISOString(),availabilityMaxAgeMinutes:30,candidatesTruncated:true,routingFacilitiesSkipped:1,incidentLocationAvailable:true,limitations:[]}}}
   else if(path==='/api/v1/reference/facilities'){data=[{id:'facility',name:'Synthetic station'}];meta={total:1}}
   else if(path==='/api/v1/reference/fire-stations'){data=[{id:'facility',name:'Synthetic station',location:{type:'Point',coordinates:[75.1,12.5]}}];meta={total:1}}
   else if(path.startsWith('/api/v1/reference/'))meta={total:0};
   else if(path==='/api/v1/routing/route'){assert.deepEqual(request.postDataJSON(),{facilityId:'facility',incidentId:'synthetic-incident'});if(routeDown)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Routing service unavailable'}})});data={distanceMetres:12000,durationSeconds:1200,geometry:{type:'LineString',coordinates:[[75.1,12.5],[75.09,12.31]]},limitations:'Synthetic route'}}
   else if(path==='/api/v1/dispatches'&&request.method()==='POST'){assignments++;assert.deepEqual(request.postDataJSON(),{incidentId:'synthetic-incident',departmentId:'department',vehicleId:'synthetic-vehicle'});if(assignments===1)return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:{message:'Availability changed; verify again'}})});data={id:'synthetic-assignment'}}
   else if(path==='/api/v1/notifications/stream')return route.fulfill({status:200,contentType:'text/event-stream',body:''});
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data,meta})});
  });
  async function login(email){await page.goto(process.env.MAP_TEST_URL||'http://127.0.0.1:35173/');await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in securely'}).click();await page.getByRole('heading',{name:'Operations overview'}).waitFor()}
  async function navigate(name){if(viewport.width<600)await page.locator('.mobile-toggle').click();await page.getByRole('button',{name,exact:true}).click()}
  async function showRecommendations(){await navigate('Incidents');await page.getByRole('button',{name:'View report'}).click();await page.getByRole('button',{name:'Recommend resources'}).click();await page.getByRole('heading',{name:'Recommended resources'}).waitFor()}
  await login('admin@example.invalid');await showRecommendations();
  const ranked=page.locator('.recommendation-card').filter({hasText:'synthetic-vehicle'});await ranked.getByText('Synthetic station',{exact:false}).waitFor();assert.equal(assignments,0);
  recommendationMode='empty';await page.getByRole('button',{name:'Refresh recommendations'}).click();await page.getByText('No ranked recommendations are available.').waitFor();
  recommendationMode='error';await page.getByRole('button',{name:'Refresh recommendations'}).click();await page.getByText('Recommendation service unavailable').waitFor();
  recommendationMode='normal';await page.getByRole('button',{name:'Recommend resources'}).click();await ranked.getByText('Synthetic station',{exact:false}).waitFor();
  await page.getByText('Coverage is incomplete:',{exact:false}).waitFor();await page.getByText('Routing is unavailable for some resources',{exact:false}).waitFor();
  assert.equal(await page.locator('.recommendation-card').filter({hasText:'stale-resource'}).getByRole('button',{name:'Select for manual assignment'}).isDisabled(),true);
  assert.equal(await page.locator('.recommendation-card').filter({hasText:'expired-resource'}).getByRole('button',{name:'Select for manual assignment'}).isDisabled(),true);
  await ranked.getByRole('button',{name:'View route on district map'}).click();await page.getByRole('alert').filter({hasText:'Routing service unavailable'}).waitFor();routeDown=false;await page.getByRole('button',{name:'Calculate route'}).click();await page.getByText('12.0 km · 20 minutes.',{exact:false}).waitFor();
  await showRecommendations();await page.locator('.recommendation-card').filter({hasText:'synthetic-vehicle'}).getByRole('button',{name:'Select for manual assignment'}).click();
  await page.getByRole('heading',{name:'Manual assignment from recommendation'}).waitFor();assert.equal(assignments,0);
  const dispatchRecommendations=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Recommendations for selected incident'})});
  await dispatchRecommendations.getByRole('button',{name:'Recommend resources'}).click();await dispatchRecommendations.getByRole('heading',{name:'Recommended resources'}).waitFor();
  await page.evaluate(()=>{window.savedTestNow=Date.now;Date.now=()=>window.savedTestNow()+7200000});
  await page.getByRole('button',{name:'Approve recommended assignment'}).click();await page.getByText('This availability report has expired.',{exact:false}).waitFor();assert.equal(assignments,0);
  await page.evaluate(()=>{Date.now=window.savedTestNow;delete window.savedTestNow});
  await page.getByRole('button',{name:'Approve recommended assignment'}).click();await page.getByText('Availability changed; verify again').waitFor();assert.equal(assignments,1);
  await page.getByRole('button',{name:'Approve recommended assignment'}).click();await page.getByText('Saved successfully.').waitFor();assert.equal(assignments,2);
  if(viewport.width<600)await page.locator('.mobile-toggle').click();await page.getByTitle('Sign out').click();await login('citizen@example.invalid');await navigate('Incidents');await page.getByRole('button',{name:'View report'}).click();assert.equal(await page.getByRole('button',{name:'Recommend resources'}).count(),0);
  assert.deepEqual(errors,[]);await page.close();
 }console.log('Recommendation browser checks passed at desktop and mobile sizes.')}finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
