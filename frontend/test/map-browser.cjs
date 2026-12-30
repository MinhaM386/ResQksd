const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   const page=await browser.newPage({viewport});page.setDefaultTimeout(8000);const errors=[];let routeStatus=200;page.on('pageerror',e=>{errors.push(e.message);console.error('Page error:',e.message)});
   await page.route('**/api/v1/**',async route=>{
    const path=new URL(route.request().url()).pathname;let data=[];let meta;
    if(path==='/api/v1/auth/login')data={accessToken:'test',refreshToken:'test'};
    else if(path==='/api/v1/auth/me')data={id:'user',roles:['ADMIN']};
    else if(path==='/api/v1/dashboard')data={};
    else if(path==='/api/v1/incidents')data=[{id:'synthetic-incident',current_status:'active',location:{type:'Point',coordinates:[75.09,12.31]}}];
    else if(path==='/api/v1/routing/route'){const payload=route.request().postDataJSON();assert.equal(payload.facilityId,'f');if(payload.destination){assert.equal(typeof payload.destination.latitude,'number');assert.equal(typeof payload.destination.longitude,'number')}else assert.equal(payload.incidentId,'synthetic-incident');if(routeStatus!==200)return route.fulfill({status:routeStatus,contentType:'application/json',body:JSON.stringify({error:{message:routeStatus===422?'No road route found':'Routing service unavailable'}})});data={distanceMetres:12300,durationSeconds:1200,geometry:{type:'LineString',coordinates:[[75.1,12.5],[75.09,12.31]]},limitations:'Synthetic route'};}
    else if(path==='/api/v1/reference/fire-stations'){data=[{id:'f',name:'Synthetic fire station',locality:'Kasaragod',location:{type:'Point',coordinates:[75.1,12.5]}},{id:'g',name:'Other station',location:{type:'Point',coordinates:[75.1001,12.5001]}}];meta={total:2};}
    else if(path==='/api/v1/reference/police-stations'||path==='/api/v1/reference/hospitals'||path==='/api/v1/reference/relief-camps')meta={total:0};
    else if(path==='/api/v1/incident-categories')data=[{id:'c',name:'Flood'}];
    else if(path==='/api/v1/notifications/stream')return route.fulfill({status:200,contentType:'text/event-stream',body:''});
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data,meta})});
   });
   await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
   await page.goto(process.env.MAP_TEST_URL||'http://127.0.0.1:38765/');
   await page.getByLabel('Email',{exact:true}).fill('test@example.invalid');await page.getByLabel('Password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in securely'}).click();
   await page.getByRole('heading',{name:'Operations overview'}).waitFor();
   async function checkSearch(){
    await page.locator('.marker-cluster').first().waitFor();
    const before=await page.evaluate(()=>{const el=document.querySelector('.marker-cluster'),a=el.getBoundingClientRect(),b=el.closest('.leaflet-container').getBoundingClientRect();return {x:a.x-b.x,y:a.y-b.y}});
    await page.getByText('Map tiles could not be loaded.',{exact:false}).first().waitFor();
    const search=page.getByLabel('Search locations');
    await search.fill('not found');await page.getByText('No matching facilities found.').waitFor();
    await search.fill('tHeTiC');const result=page.locator('.map-search-results button').filter({hasText:'Synthetic fire station'});
    await result.waitFor();assert.match(await result.innerText(),/Fire stations · Kasaragod/);
    await result.click();await page.locator('.leaflet-popup-content').getByText('Synthetic fire station',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Clear location search'}).click();await page.locator('.marker-cluster').first().waitFor();
    await page.waitForFunction(expected=>{const el=document.querySelector('.marker-cluster');if(!el)return false;const a=el.getBoundingClientRect(),b=el.closest('.leaflet-container').getBoundingClientRect();return Math.abs(a.x-b.x-expected.x)<2&&Math.abs(a.y-b.y-expected.y)<2},before,{timeout:8000});
    await page.getByRole('checkbox',{name:'Fire stations'}).uncheck();
    await search.fill('FIRE');await page.locator('.map-search-results button').filter({hasText:'Synthetic fire station'}).click();
    await page.locator('.leaflet-popup-content').getByText('Synthetic fire station',{exact:true}).waitFor();assert.equal(await page.getByRole('checkbox',{name:'Fire stations'}).isChecked(),true);
    await page.getByRole('button',{name:'Clear location search'}).click();assert.equal(await page.getByRole('checkbox',{name:'Fire stations'}).isChecked(),false);
    await page.getByRole('checkbox',{name:'Fire stations'}).check();
   }
   await checkSearch();
   if(viewport.width<600)await page.locator('.mobile-toggle').click();
   await page.getByRole('button',{name:'District map',exact:true}).click();
   await checkSearch();
   await page.locator('.map-routing select').nth(0).selectOption('f');await page.locator('.map-routing select').nth(2).selectOption('synthetic-incident');await page.getByRole('button',{name:'Calculate route'}).click();
   await page.getByText('12.3 km · 20 minutes.',{exact:false}).waitFor();assert.ok(await page.locator('.leaflet-overlay-pane path').count()>0);
   await page.getByRole('button',{name:'Clear route'}).click();assert.equal(await page.getByText('12.3 km · 20 minutes.',{exact:false}).count(),0);
   routeStatus=422;await page.getByRole('button',{name:'Calculate route'}).click();await page.getByText('No road route found').waitFor();
   routeStatus=503;await page.getByRole('button',{name:'Calculate route'}).click();await page.getByText('Routing service unavailable').waitFor();
   routeStatus=200;await page.locator('.map-routing select').nth(1).selectOption('manual');await page.locator('.leaflet-map').click({position:{x:120,y:120}});await page.getByRole('button',{name:'Calculate route'}).click();await page.getByText('12.3 km · 20 minutes.',{exact:false}).waitFor();
   await page.getByRole('button',{name:'Fit to district'}).click();
   if(viewport.width<600)await page.locator('.mobile-toggle').click();
   await page.getByRole('button',{name:'Incidents',exact:true}).click();
   await page.locator('.leaflet-map').click({position:{x:120,y:120}});
   assert.notEqual(await page.getByLabel('Latitude',{exact:true}).inputValue(),'');
   assert.notEqual(await page.getByLabel('Longitude',{exact:true}).inputValue(),'');
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('Map browser checks passed on desktop and mobile with mock APIs and blocked tiles.');
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
