// Interactive authentication smoke test. Never prints or writes credentials or tokens.
const readline=require('node:readline/promises');
const {stdin,stdout}=require('node:process');
async function hidden(prompt) {
 if (!stdin.isTTY) throw new Error('Interactive terminal required');
 stdout.write(prompt);stdin.setRawMode(true);stdin.resume();
 return new Promise((resolve,reject)=>{
  let value='';
  const cleanup=()=>{stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();};
  const onData=chunk=>{for(const c of chunk.toString('utf8')){
   if(c==='\u0003'){cleanup();reject(new Error('Cancelled'));return;}
   if(c==='\n'||c==='\r'){cleanup();stdout.write('\n');resolve(value);return;}
   if(c==='\u007f')value=value.slice(0,-1);else value+=c;
  }};
  stdin.on('data',onData);
 });
}
async function main(){
 if(!stdin.isTTY) throw new Error('Interactive terminal required');
 const rl=readline.createInterface({input:stdin,output:stdout});
 const email=(await rl.question('Administrator email: ')).trim();rl.close();
 const password=await hidden('Administrator password: ');
 const base='http://127.0.0.1:3000/api/v1';
 const login=await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});
 if(!login.ok) throw new Error('Authentication failed');
 const tokens=(await login.json()).data;
 try {
  const headers={authorization:`Bearer ${tokens.accessToken}`};
  const me=await fetch(base+'/auth/me',{headers});
  const facilities=await fetch(base+'/reference/facilities?limit=1',{headers});
  const nearby=await fetch(base+'/reference/facilities-nearby?latitude=12.5&longitude=75&radiusMeters=10000&limit=1',{headers});
  const dashboard=await fetch(base+'/dashboard',{headers});
  const incidents=await fetch(base+'/incidents?limit=1',{headers});
  const resources=await fetch(base+'/resources/units?limit=1',{headers});
  const assignments=await fetch(base+'/assignments',{headers});
  if(!me.ok||!facilities.ok||!nearby.ok||!dashboard.ok||!incidents.ok||!resources.ok||!assignments.ok) throw new Error('An authenticated API check failed');
  console.log('Authenticated administrator, facility, nearby, dashboard, incident, resource and assignment API checks passed.');
 } finally {
  const logout=await fetch(base+'/auth/logout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken:tokens.refreshToken})});
  if(!logout.ok) console.error('Session revocation failed; operator review required.');
 }
}
main().catch(()=>{console.error('Verification failed. No credential details were printed.');process.exitCode=1;});
