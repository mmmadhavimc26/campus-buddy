import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAccountClient} from '../src/account.js';

const config={supabaseUrl:'https://oauth.example',supabaseKey:'sb_publishable_test'};
const memory=()=>{const rows=new Map();return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};};
const reply=value=>new Response(JSON.stringify(value));

test('Google sign-in binds the exchange to a verifier, verifies the user and trusts server account classification', async()=>{
  const storage=memory(),legacyStorage=memory();
  let exchange;
  const user={id:'student-1',email:'person@mc.vjti.ac.in',user_metadata:{role:'admin'}};
  const client=createAccountClient(config,{storage,legacyStorage,fetcher:async(url,options)=>{
    if(url.endsWith('/settings'))return reply({external:{google:true}});
    if(url.includes('grant_type=pkce')){exchange=JSON.parse(options.body);return reply({access_token:'supabase-access',refresh_token:'supabase-refresh',expires_in:3600,provider_token:'do-not-store-google-token'});}
    if(url.endsWith('/user')){assert.equal(options.headers.Authorization,'Bearer supabase-access');return reply(user);}
    if(url.includes('admin_users'))return reply([]);
    if(url.endsWith('current_account_type'))return reply('student');
    throw Error('Unexpected request');
  }});
  const url=new URL(await client.googleSignInUrl('http://localhost:5176/?oauth=google'));
  const pending=JSON.parse(legacyStorage.getItem('vjti-google-oauth:'+config.supabaseUrl));
  assert.equal(url.searchParams.get('provider'),'google');
  assert.equal(url.searchParams.get('code_challenge_method'),'s256');
  assert.equal(url.searchParams.get('code_challenge'),createHash('sha256').update(pending.verifier).digest('base64url'));
  assert.ok(!url.href.includes(pending.verifier));
  await client.completeGoogleSignIn('one-use-code');
  assert.deepEqual(exchange,{auth_code:'one-use-code',code_verifier:pending.verifier});
  assert.equal(client.state().accountType,'student');
  assert.equal(client.state().admin,false);
  assert.equal(legacyStorage.getItem('vjti-google-oauth:'+config.supabaseUrl),null);
  assert.ok(!storage.getItem('vjti-session:'+config.supabaseUrl).includes('do-not-store-google-token'));
  await assert.rejects(client.completeGoogleSignIn('one-use-code'),/expired or started in another tab/);
});

test('missing or expired Google attempts cannot exchange codes and disabled provider cannot start',async()=>{
  let requests=0;
  const legacyStorage=memory();
  const client=createAccountClient(config,{storage:memory(),legacyStorage,fetcher:async()=>{requests++;return reply({external:{google:false}});}});
  await assert.rejects(client.completeGoogleSignIn('unsolicited'),/expired/);
  legacyStorage.setItem('vjti-google-oauth:'+config.supabaseUrl,JSON.stringify({verifier:'old',createdAt:Date.now()-11*60*1000}));
  await assert.rejects(client.completeGoogleSignIn('expired'),/expired/);
  assert.equal(requests,0);
  await assert.rejects(client.googleSignInUrl('https://campus.example/'),/not available yet/);
  assert.equal(requests,1);
});

test('user metadata cannot set a student category when server classification is visitor or unavailable',async()=>{
  for(const category of ['visitor',null]){
    const client=createAccountClient(config,{storage:memory(),legacyStorage:memory(),fetcher:async url=>{
      if(url.includes('grant_type=password'))return reply({access_token:'token',refresh_token:'refresh',expires_in:3600,user:{id:'visitor',user_metadata:{account_type:'student',role:'admin'}}});
      if(url.includes('admin_users'))return reply([]);
      if(category===null)throw Error('Migration not applied');
      return reply(category);
    }});
    await client.signIn('someone@gmail.com','password');
    assert.equal(client.state().accountType,category);
    assert.equal(client.state().admin,false);
  }
});
