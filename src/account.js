function browserStorage(name) {
  try { return globalThis[name]; } catch { return undefined; }
}

function verifiedAuthenticator(accessToken) {
  try {
    const payload = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const {aal, amr} = JSON.parse(atob(payload));
    return aal === 'aal2' && Array.isArray(amr) && amr.some(entry => entry?.method === 'totp');
  } catch { return false; }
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
  let session=null,user=null,adminMember=null,refreshing=null,accountType=null,mfaAttempt=null;
  const state=()=>{
    const demo = Boolean(session?.demo);
    const admin = Boolean(adminMember && (demo || verifiedAuthenticator(session?.access_token)));
    const adminMfaRequired = configured && Boolean(adminMember) && !admin;
    return {user,admin,adminMfaRequired,accountType,demo,configured,
      canManageAdmins:admin && adminMember.can_manage_admins === true,
      promptForAdminMfa:adminMfaRequired && adminMember.prompt_for_admin_mfa === true};
  };
  function remember(){try{if(session)storage?.setItem(storageKey,JSON.stringify(session));else storage?.setItem(storageKey,'null');}catch{}}
  function clear(){session=null;user=null;adminMember=null;accountType=null;mfaAttempt=null;remember();onChange(state());}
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
    const previousAdmin = state().admin;
    session = readSession();
    if (!session && user) { user=null; adminMember=null; accountType=null; mfaAttempt=null; onChange(state()); }
    else if (previousAdmin !== state().admin) onChange(state());
    if(!configured||!session||session.demo)return null;
    if(session.expires_at*1000>Date.now()+60000)return session.access_token;
    if(!refreshing)refreshing=(async()=>{try{
      const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});
      const wasAdmin = state().admin;
      session={...next,expires_at:next.expires_at??Math.floor(Date.now()/1000)+next.expires_in};remember();
      if (wasAdmin !== state().admin) onChange(state());
      return session.access_token;
    }catch(error){clear();throw new Error('Your session expired. Please sign in again.');}finally{refreshing=null;}})();
    return refreshing;
  }
  async function loadRole(){
    adminMember=null;
    accountType=null;
    const rows=await request('/rest/v1/admin_users',{token:await token()});
    if(user && Array.isArray(rows))adminMember=rows.find(row=>row.user_id===user.id)??null;
    if (!adminMember) mfaAttempt=null;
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
      user={id:match.id,email:match.email};adminMember=match.role==='admin'?{user_id:user.id}:null;session={demo:true,user,role:match.role};remember();onChange(state());return state();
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
    user=verifiedUser;adminMember=null;mfaAttempt=null;remember();
    try { await loadRole(); } catch { clear(); throw new Error('Account permissions could not be loaded. Check the database setup and sign in again.'); }
    onChange(state());return state();
  }
  function cancelGoogleSignIn() { try { legacyStorage?.removeItem(oauthKey); } catch {} }
  async function restore(){
    const saved=readSession();
    if(!saved){session=null;user=null;adminMember=null;accountType=null;mfaAttempt=null;onChange(state());return state();}
    if(!configured&&saved.demo){
      const role=saved.role==='admin'?'admin':'user';user={id:role==='admin'?'demo-admin':'demo-student',email:role==='admin'?'admin@demo.local':'student@demo.local'};adminMember=role==='admin'?{user_id:user.id}:null;session={demo:true,user,role};onChange(state());return state();
    }
    if(!configured||saved.demo)return state();
    if (session?.access_token !== saved.access_token && session?.refresh_token !== saved.refresh_token) mfaAttempt=null;
    session=saved;
    try{const restored=await request('/auth/v1/user',{token:await token()});if(user?.id!==restored.id)mfaAttempt=null;user=restored;await loadRole();onChange(state());}catch{clear();}
    return state();
  }
  async function signOut(){const access=await token().catch(()=>null);try{if(access)await request('/auth/v1/logout',{method:'POST',token:access});}finally{clear();}}
  async function checkAdminMembership(){
    if(configured&&user){
      try { await loadRole(); }
      catch {
        adminMember=null;
        throw new Error('Could not verify administrator access. Check your connection and try again.');
      } finally { onChange(state()); }
    }
    if(!user||!adminMember)throw new Error('Administrator access is required.');
  }
  async function requireAdmin(){
    await checkAdminMembership();
    if (!state().admin) throw new Error('Use your authenticator to unlock administrator tools.');
  }

  async function addAdmin(email) {
    await requireAdmin();
    if (!state().canManageAdmins) throw new Error('Only the main administrator can add administrators.');
    return request('/rest/v1/rpc/campus_add_admin',{
      method:'POST',token:await token(),body:{p_email:email.trim()}
    });
  }

  async function beginAdminMfa() {
    if (!configured) throw new Error('An authenticator is used for connected administrator accounts.');
    await checkAdminMembership();
    if (state().admin) return {verified:true};
    mfaAttempt = null;
    const access = await token();
    const current = await request('/auth/v1/user',{token:access});
    if (current?.id !== user?.id) throw new Error('Your session changed. Please sign in again.');

    const factorName = 'Campus Buddy Admin';
    const factors = (current.factors ?? []).filter(factor => factor.factor_type === 'totp' && factor.id);
    let choices = factors.filter(factor => factor.status === 'verified');
    let setup = null;
    if (!choices.length) {
      // Supabase will not return the secret again for an unfinished enrollment.
      const abandoned = factors.filter(factor => factor.status === 'unverified' && factor.friendly_name === factorName);
      for (const factor of abandoned) {
        await request(`/auth/v1/factors/${encodeURIComponent(factor.id)}`,{method:'DELETE',token:access});
      }
      const enrolled = await request('/auth/v1/factors',{
        method:'POST', token:access, body:{factor_type:'totp',friendly_name:factorName,issuer:'Campus Buddy'}
      });
      if (!enrolled?.id || !enrolled.totp?.uri?.startsWith('otpauth://totp/') || !enrolled.totp?.secret) {
        throw new Error('Authenticator setup could not start. Please try again.');
      }
      choices = [{id:enrolled.id,friendly_name:factorName}];
      setup = {uri:enrolled.totp.uri,secret:enrolled.totp.secret};
    }
    mfaAttempt = {userId:user.id, ids:choices.map(factor=>factor.id)};
    return {setup, factors:choices.map((factor,i)=>({id:factor.id,label:factor.friendly_name || `Authenticator ${i+1}`}))};
  }

  async function verifyAdminMfa(factorId, code) {
    if (!configured || !/^\d{6}$/.test(code)) throw new Error('Enter the six-digit code from your authenticator.');
    await checkAdminMembership();
    if (state().admin) return state();
    if (mfaAttempt?.userId !== user?.id || !mfaAttempt?.ids.includes(factorId)) {
      throw new Error('Open administrator tools again to restart verification.');
    }
    const access = await token();
    const endpoint = `/auth/v1/factors/${encodeURIComponent(factorId)}`;
    const challenge = await request(`${endpoint}/challenge`,{method:'POST',body:{},token:access});
    if (!challenge?.id) throw new Error('Could not start verification. Please try again.');
    const result = await request(`${endpoint}/verify`,{
      method:'POST',token:access,body:{challenge_id:challenge.id,code}
    });
    if (!verifiedAuthenticator(result?.access_token) || !result.refresh_token || !Number.isFinite(result.expires_in)) {
      throw new Error('Supabase did not confirm your authenticator. Please sign in again.');
    }
    session = {user,access_token:result.access_token,refresh_token:result.refresh_token,
      expires_at:Math.floor(Date.now()/1000)+result.expires_in};
    mfaAttempt = null;
    remember();
    await requireAdmin();
    return state();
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
    requireAdmin: () => exclusive(requireAdmin),
    addAdmin: email => exclusive(() => addAdmin(email)),
    beginAdminMfa: () => exclusive(beginAdminMfa),
    verifyAdminMfa: (factorId, code) => exclusive(() => verifyAdminMfa(factorId, code))
  };
}
