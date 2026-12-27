type Tokens = { accessToken: string; refreshToken: string };
type ApiFailure = { error?: { message?: string | string[] } };
let tokens: Tokens | null = null;
let refreshing: Promise<boolean> | null = null;
let generation = 0;
let onExpired: (() => void) | undefined;
const base = import.meta.env.VITE_API_BASE_URL ?? '';

export function onSessionExpired(callback: () => void) { onExpired = callback; }
export function clearSession() { tokens = null; generation++; }
export function isAuthenticated() { return tokens !== null; }
export async function login(email: string, password: string) {
  const response = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({email,password}) });
  if (!response.ok) throw new Error('Sign-in failed. Check your credentials.');
  const result = await response.json() as {data:Tokens};
  tokens = result.data; generation++;
}
export async function register(email:string,displayName:string,password:string) {
  const response=await fetch(`${base}/api/v1/auth/register`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,displayName,password})});
  if(!response.ok){const body=await response.json().catch(()=>({})) as ApiFailure;const message=body.error?.message;throw new Error(Array.isArray(message)?message.join('; '):message??'Registration failed')}
}
async function refresh(): Promise<boolean> {
  if (!tokens) return false;
  const version=generation, token=tokens.refreshToken;
  try {
    const response = await fetch(`${base}/api/v1/auth/refresh`, {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken:token})});
    if(version!==generation) return false;
    if (!response.ok) { clearSession(); onExpired?.(); return false; }
    const body = await response.json() as {data:Tokens};
    if(version!==generation) return false;
    tokens = body.data; return true;
  } catch { if(version===generation){clearSession();onExpired?.();} return false; }
}
async function refreshOnce(){ refreshing ??= refresh().finally(()=>{refreshing=null;});return refreshing; }
export async function request<T>(path:string, options:RequestInit = {}, retry=true):Promise<T> {
  const headers = new Headers(options.headers);
  if (tokens) headers.set('authorization',`Bearer ${tokens.accessToken}`);
  if (options.body) headers.set('content-type','application/json');
  const response=await fetch(`${base}/api/v1${path}`,{...options,headers});
  if(response.status===401 && retry && tokens){
    if(await refreshOnce()) return request<T>(path,options,false);
  }
  if(!response.ok){
    const payload=await response.json().catch(()=>({})) as ApiFailure;
    const message=payload.error?.message;
    throw new Error(Array.isArray(message)?message.join('; '):message ?? `Request failed (${response.status})`);
  }
  if(response.status===204) return undefined as T;
  return await response.json() as T;
}
export async function logout() {
  if(refreshing) await refreshing;
  const refreshToken=tokens?.refreshToken;
  clearSession();
  if(refreshToken) {
    const response=await fetch(`${base}/api/v1/auth/logout`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken})});
    if(!response.ok) throw new Error('The session could not be revoked. Contact an administrator.');
  }
}
export async function notificationStream(signal:AbortSignal,onUpdate:()=>void) {
  if(!tokens) return;
  let response=await fetch(`${base}/api/v1/notifications/stream`,{headers:{authorization:`Bearer ${tokens.accessToken}`},signal});
  if(response.status===401 && await refreshOnce() && tokens) response=await fetch(`${base}/api/v1/notifications/stream`,{headers:{authorization:`Bearer ${tokens.accessToken}`},signal});
  if(!response.ok || !response.body) throw new Error('Real-time notifications unavailable');
  const reader=response.body.getReader(); const decoder=new TextDecoder(); let buffer='';
  while(!signal.aborted){
    const {value,done}=await reader.read(); if(done) break;
    buffer+=decoder.decode(value,{stream:true});
    const chunks=buffer.split('\n\n'); buffer=chunks.pop() ?? '';
    if(chunks.some(chunk=>chunk.includes('event: notification-count'))) onUpdate();
  }
}
