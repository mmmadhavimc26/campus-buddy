function browserStorage(name) {
  try { return globalThis[name]; } catch { return undefined; }
}

export function createAccountClient(config,{
  fetcher=globalThis.fetch,
  storage=browserStorage('localStorage'),
  legacyStorage=browserStorage('sessionStorage'),
  onChange=()=>{}
}={}){
  const configured=Boolean(config.supabaseUrl&&config.supabaseKey);
  const storageKey=`vjti-session:${configured?config.supabaseUrl:'demo'}`;
  const oauthKey=`vjti-google-oauth:${config.supabaseUrl}`;
  let session=null,user=null,admin=false,refreshing=null,accountType=null;
  const state=()=>({user,admin,accountType,demo:Boolean(session?.demo),configured});
  function remember(){try{if(session)storage?.setItem(storageKey,JSON.stringify(session));else storage?.setItem(storageKey,'null');}catch{}}
  function clear(){session=null;user=null;admin=false;accountType=null;remember();onChange(state());}
  async function request(path,{method='GET',body,token}={}){
    const response=await fetcher(`${config.supabaseUrl}${path}`,{method,headers:{apikey:config.supabaseKey,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});
    const text=await response.text();let result=null;try{result=text?JSON.parse(text):null;}catch{}
    if(!response.ok)throw new Error(result?.msg||result?.error_description||result?.message||'The request failed. Please try again.');
    return result;
  }
  // A persistent logout marker also prevents an old tab session being restored.
  function readSession() {
    try {
      let raw = storage?.getItem(storageKey);
      if (raw == null) {
        raw = legacyStorage?.getItem(storageKey);
        if (raw != null) storage?.setItem(storageKey, raw);
      }
      legacyStorage?.removeItem(storageKey);
      return raw == null ? (storage ? null : session) : JSON.parse(raw);
    } catch { return session; }
  }
  let queue = Promise.resolve();
  function exclusive(action) {
    const run = () => globalThis.navigator?.locks
      ? globalThis.navigator.locks.request(storageKey, action)
      : action();
    const task = queue.then(run, run);
    queue = task.catch(() => {});
    return task;
  }
  async function token(){
    session = readSession();
    if (!session && user) { user=null; admin=false; accountType=null; onChange(state()); }
    if(!configured||!session||session.demo)return null;
    if(session.expires_at*1000>Date.now()+60000)return session.access_token;
    if(!refreshing)refreshing=(async()=>{try{
      const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});
      session={...next,expires_at:next.expires_at??Math.floor(Date.now()/1000)+next.expires_in};remember();return session.access_token;
    }catch(error){clear();throw new Error('Your session expired. Please sign in again.');}finally{refreshing=null;}})();
    return refreshing;
  }
  async function loadRole(){
    admin=false;
    accountType=null;
    const rows=await request('/rest/v1/admin_users?select=user_id',{token:await token()});
    admin=Array.isArray(rows)&&rows.some(row=>row.user_id===user.id);
    try {
      const type=await request('/rest/v1/rpc/current_account_type',{method:'POST',body:{},token:await token()});
      accountType=['student','visitor'].includes(type)?type:null;
    } catch { /* Existing databases can still sign in before this additive migration. */ }
  }
  async function signIn(email,password){
    clear();
    if(!configured){
      const demos=[{email:'admin@demo.local',password:'Admin123!',id:'demo-admin',role:'admin'},{email:'student@demo.local',password:'Student123!',id:'demo-student',role:'user'}];
      const match=demos.find(n=>n.email===email.trim().toLowerCase()&&n.password===password);
      if(!match)throw new Error('Incorrect demo email or password.');
      user={id:match.id,email:match.email};admin=match.role==='admin';session={demo:true,user,role:match.role};remember();onChange(state());return state();
    }
    const result=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:email.trim(),password}});
    session={...result,expires_at:result.expires_at??Math.floor(Date.now()/1000)+result.expires_in};user=result.user;remember();
    try{await loadRole();}catch{clear();throw new Error('Account permissions could not be loaded. Run the updated database schema, then sign in again.');}
    onChange(state());return state();
  }
  async function signUp(email, password, redirectTo) {
    if (!configured) throw new Error('Account creation is available when the campus database is connected.');
    if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
    const redirect = new URL(redirectTo);
    if (redirect.protocol !== 'https:' && !(redirect.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(redirect.hostname))) {
      throw new Error('Account confirmation requires HTTPS or a local preview.');
    }
    const result = await request(`/auth/v1/signup?redirect_to=${encodeURIComponent(redirect.href)}`, {
      method: 'POST', body: {email: email.trim(), password}
    });
    // Registration never sets a role or signs someone in. Password login verifies membership.
    return {confirmationRequired: !result?.access_token};
  }
  async function googleSignInUrl(redirectTo) {
    if (!configured) throw new Error('Google sign-in is unavailable in demo mode.');
    const settings = await request('/auth/v1/settings');
    if (!settings.external?.google) throw new Error('Google sign-in is not available yet. Please use email and password.');
    const redirect = new URL(redirectTo);
    if (redirect.protocol !== 'https:' && !(redirect.protocol === 'http:' && ['localhost','127.0.0.1'].includes(redirect.hostname))) {
      throw new Error('Sign-in requires HTTPS or a local preview.');
    }
    const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const pending = JSON.stringify({verifier, createdAt: Date.now()});
    try {
      legacyStorage?.setItem(oauthKey,pending);
      if (legacyStorage?.getItem(oauthKey) !== pending) throw new Error();
    } catch { throw new Error('Allow browser storage to use Google sign-in.'); }
    const url = new URL(`${config.supabaseUrl}/auth/v1/authorize`);
    url.search = new URLSearchParams({provider:'google',redirect_to:redirect.href,code_challenge:challenge,code_challenge_method:'s256',prompt:'select_account'});
    return url.href;
  }
  async function completeGoogleSignIn(code) {
    if (!configured) throw new Error('The account connection is unavailable.');
    let pending;
    try { pending=JSON.parse(legacyStorage?.getItem(oauthKey)??'null'); legacyStorage?.removeItem(oauthKey); } catch {}
    if (!pending?.verifier || !code || !Number.isFinite(pending.createdAt) || Date.now()-pending.createdAt > 10*60*1000 || pending.createdAt > Date.now()) {
      throw new Error('This sign-in attempt expired or started in another tab. Please choose Continue with Google again.');
    }
    const result=await request('/auth/v1/token?grant_type=pkce',{method:'POST',body:{auth_code:code,code_verifier:pending.verifier}});
    if (!result?.access_token || !result.refresh_token || !Number.isFinite(result.expires_in)) throw new Error('Google sign-in did not return a valid session. Please try again.');
    const verifiedUser=await request('/auth/v1/user',{token:result.access_token});
    if (!verifiedUser?.id) throw new Error('Your account could not be verified. Please sign in again.');
    // Keep only the Supabase session, never the Google provider's access token.
    session={access_token:result.access_token,refresh_token:result.refresh_token,expires_at:Math.floor(Date.now()/1000)+result.expires_in,user:verifiedUser};
    user=verifiedUser;admin=false;remember();
    try { await loadRole(); } catch { clear(); throw new Error('Account permissions could not be loaded. Check the database setup and sign in again.'); }
    onChange(state());return state();
  }
  function cancelGoogleSignIn() { try { legacyStorage?.removeItem(oauthKey); } catch {} }
  async function restore(){
    const saved=readSession();
    if(!saved){session=null;user=null;admin=false;accountType=null;onChange(state());return state();}
    if(!configured&&saved.demo){
      const role=saved.role==='admin'?'admin':'user';user={id:role==='admin'?'demo-admin':'demo-student',email:role==='admin'?'admin@demo.local':'student@demo.local'};admin=role==='admin';session={demo:true,user,role};onChange(state());return state();
    }
    if(!configured||saved.demo)return state();
    session=saved;
    try{user=await request('/auth/v1/user',{token:await token()});await loadRole();onChange(state());}catch{clear();}
    return state();
  }
  async function signOut(){const access=await token().catch(()=>null);try{if(access)await request('/auth/v1/logout',{method:'POST',token:access});}finally{clear();}}
  async function requireAdmin(){
    if(configured&&user){await loadRole();onChange(state());}
    if(!user||!admin)throw new Error('Administrator access is required.');
  }
  globalThis.addEventListener?.('storage', event => {
    if (event.key === storageKey || event.key === null) void exclusive(restore);
  });
  return {
    state,
    token: () => exclusive(token),
    restore: () => exclusive(restore),
    signIn: (email, password) => exclusive(() => signIn(email, password)),
    signUp: (email, password, redirectTo) => exclusive(() => signUp(email, password, redirectTo)),
    googleSignInUrl: redirectTo => exclusive(() => googleSignInUrl(redirectTo)),
    completeGoogleSignIn: code => exclusive(() => completeGoogleSignIn(code)),
    cancelGoogleSignIn,
    signOut: () => exclusive(signOut),
    requireAdmin: () => exclusive(requireAdmin)
  };
}
