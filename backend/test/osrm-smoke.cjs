const assert=require('node:assert/strict');
const base=process.env.OSRM_URL||'http://127.0.0.1:5001';
const target=new URL(base);assert.equal(target.protocol,'http:');assert.ok(['127.0.0.1','localhost','[::1]'].includes(target.hostname),'Refusing nonlocal routing service');
async function get(path){const response=await fetch(base+path,{signal:AbortSignal.timeout(5000)});return {status:response.status,body:await response.json()};}
async function main(){
 const route=await get('/route/v1/driving/74.9869,12.4996;75.09,12.31?overview=full&geometries=geojson&radiuses=1000;1000');
 assert.equal(route.body.code,'Ok');assert.ok(route.body.routes[0].distance>0);assert.equal(route.body.routes[0].geometry.type,'LineString');
 assert.ok(Math.abs(route.body.routes[0].geometry.coordinates[0][0]-74.9869)<0.01,'geometry uses longitude first');
 const border=await get('/route/v1/driving/74.9869,12.4996;74.856,12.87?overview=false&radiuses=1000;1000');assert.equal(border.body.code,'Ok');
 const matrix=await get('/table/v1/driving/74.9869,12.4996;75.09,12.31;74.856,12.87?sources=0;1&destinations=2&annotations=distance,duration&radiuses=1000;1000;1000');assert.equal(matrix.body.code,'Ok');assert.equal(matrix.body.distances.length,2);assert.ok(matrix.body.distances[0][0]>0);
 const invalid=await get('/route/v1/driving/181,91;75,12');assert.notEqual(invalid.body.code,'Ok');
 const far=await get('/route/v1/driving/0,0;74.9869,12.4996?radiuses=1000;1000');assert.equal(far.body.code,'NoSegment');
 console.log(`OSRM sample route ${Math.round(route.body.routes[0].distance)} m; border route ${Math.round(border.body.routes[0].distance)} m; matrix and invalid/snap checks passed.`);
}
main().catch(error=>{console.error(error);process.exitCode=1});
