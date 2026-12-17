import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountClient} from '../src/account.js';
import {locationChanges} from '../src/location-editor.js';
import {testAccessToken} from './auth-fixtures.mjs';
const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const config={supabaseUrl:'https://campus.supabase.co',supabaseKey:'sb_publishable_example'};

test('old tab sessions migrate and a logout prevents their restoration in other tabs', async () => {
  const storage=memory(), legacyStorage=memory(), staleTab=memory();
  const key='vjti-session:demo', saved=JSON.stringify({demo:true,role:'admin'});
  legacyStorage.setItem(key,saved);
  staleTab.setItem(key,saved);
  const client=createAccountClient({}, {storage,legacyStorage});
  await client.restore();
  assert.equal(client.state().admin,true);
  assert.equal(legacyStorage.getItem(key),null);
  await client.signOut();
  const other=createAccountClient({}, {storage,legacyStorage:staleTab});
  await other.restore();
  assert.equal(other.state().user,null);
});

test('cleared persistent storage signs an existing client out on restore', async () => {
  const storage=memory(), client=createAccountClient({}, {storage,legacyStorage:memory()});
  await client.signIn('admin@demo.local','Admin123!');
  storage.removeItem('vjti-session:demo');
  await client.restore();
  assert.equal(client.state().user,null);
  assert.equal(client.state().admin,false);
});
test('demo student cannot edit; demo administrator can; sign out removes access',async()=>{
  const storage=memory(),client=createAccountClient({}, {storage});
  await assert.rejects(client.signIn('student@demo.local','wrong'));
  await client.signIn('student@demo.local','Student123!');
  assert.equal(client.state().demo,true);await assert.rejects(client.requireAdmin());
  await client.signIn('admin@demo.local','Admin123!');await client.requireAdmin();
  assert.equal(client.state().admin,true);
  const restored=createAccountClient({}, {storage});await restored.restore();assert.equal(restored.state().admin,true);
  await client.signOut();await assert.rejects(client.requireAdmin());
});
test('real account role comes from protected membership, not user metadata',async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{calls.push({url,options});
    if(url.includes('grant_type=password'))return reply({access_token:'user-token',refresh_token:'refresh',expires_in:3600,user:{id:'user-1',email:'student@example.com',user_metadata:{role:'admin'}}});
    if(url.includes('admin_users'))return reply([]);
    throw new Error('Unexpected request');
  };
  const client=createAccountClient(config,{fetcher,storage:memory()});
  await client.signIn('student@example.com','password');assert.equal(client.state().admin,false);await assert.rejects(client.requireAdmin());
  assert.equal(calls.find(n=>n.url.includes('admin_users')).options.headers.Authorization,'Bearer user-token');
  assert.ok(!JSON.stringify(client.state()).includes('password'));
});
test('real administrator membership is rechecked before editing',async()=>{
  let granted=true;
  const fetcher=async(url)=>url.includes('grant_type=password')?reply({access_token:testAccessToken(),refresh_token:'refresh',expires_in:3600,user:{id:'admin-1'}}):reply(granted?[{user_id:'admin-1'}]:[]);
  const client=createAccountClient(config,{fetcher,storage:memory()});await client.signIn('admin@example.com','password');await client.requireAdmin();
  granted=false;await assert.rejects(client.requireAdmin());assert.equal(client.state().admin,false);
});

test('a connected admin needs a TOTP-verified session, and visitors cannot start admin MFA',async()=>{
  for (const [member,accessToken] of [[true,testAccessToken('aal1','password')],[true,testAccessToken('aal2','mfa/phone')],[false,testAccessToken()]]) {
    const user={id:'account-1'};
    const client=createAccountClient(config,{storage:memory(),fetcher:async url=>{
      if(url.includes('grant_type=password'))return reply({user,access_token:accessToken,refresh_token:'refresh',expires_in:3600});
      if(url.includes('admin_users'))return reply(member?[{user_id:user.id}]:[]);
      if(url.endsWith('/rpc/current_account_type'))return reply('visitor');
      assert.fail('Unexpected authentication request: '+url);
    }});
    await client.signIn('person@example.test','test-password');
    assert.equal(client.state().admin,false);
    assert.equal(client.state().adminMfaRequired,member);
    await assert.rejects(client.requireAdmin(),member?/authenticator/:/Administrator access/);
    if (!member) await assert.rejects(client.beginAdminMfa(),/Administrator access/);
  }
});

test('registration sends credentials only to Supabase and never assigns roles or stores a password', async () => {
  const storage=memory(), calls=[];
  const client=createAccountClient(config,{storage,legacyStorage:memory(),fetcher:async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});
    return reply({id:'new-user',user_metadata:{role:'admin'}});
  }});
  const result=await client.signUp(' student@example.com ','a-test-password','http://localhost:5176/?account=confirm');
  assert.equal(result.confirmationRequired,true);
  assert.deepEqual(calls[0].body,{email:'student@example.com',password:'a-test-password'});
  assert.equal(new URL(calls[0].url).searchParams.get('redirect_to'),'http://localhost:5176/?account=confirm');
  assert.equal(client.state().user,null);
  assert.equal(client.state().admin,false);
  assert.equal(storage.getItem('vjti-session:'+config.supabaseUrl),null);
  await assert.rejects(client.signUp('student@example.com','short','https://campus.example/'),/at least 8/);
  await assert.rejects(client.signUp('student@example.com','a-test-password','http://campus.example/'),/requires HTTPS/);
  assert.equal(calls.length,1);
});

test('auto-confirm registration still requires explicit sign-in and demo registration is unavailable', async () => {
  const client=createAccountClient(config,{storage:memory(),fetcher:async()=>reply({access_token:'unused',refresh_token:'unused',user:{id:'u1'}})});
  assert.equal((await client.signUp('user@example.com','a-test-password','https://campus.example/')).confirmationRequired,false);
  assert.equal(client.state().user,null);
  const demo=createAccountClient({}, {storage:memory()});
  await assert.rejects(demo.signUp('user@example.com','a-test-password','https://campus.example/'),/database is connected/);
});
test('expired tokens refresh and demo sessions cannot be used with cloud configuration',async()=>{
  const storage=memory();storage.setItem('vjti-session:'+config.supabaseUrl,JSON.stringify({demo:true,role:'admin'}));
  const noDemo=createAccountClient(config,{storage,fetcher:()=>{throw new Error('A demo must not send auth requests');}});await noDemo.restore();assert.equal(noDemo.state().user,null);
  let refreshed=0;
  const fetcher=async(url,options)=>{
    if(url.includes('grant_type=password'))return reply({access_token:'expired',refresh_token:'refresh-1',expires_at:0,user:{id:'admin-1'}});
    if(url.includes('grant_type=refresh_token')){refreshed++;assert.equal(JSON.parse(options.body).refresh_token,'refresh-1');return reply({access_token:'fresh',refresh_token:'refresh-2',expires_in:3600});}
    assert.equal(options.headers.Authorization,'Bearer fresh');return reply([{user_id:'admin-1'}]);
  };
  const client=createAccountClient(config,{storage:memory(),fetcher});await client.signIn('admin@example.com','password');assert.equal(await client.token(),'fresh');assert.equal(refreshed,1);
});
test('location editor accepts only editable fields and validates names and lists',()=>{
  const result=locationChanges({name:' Updated library ',category:'Library',aliases:'CCF\nCCF\nBooks',facilities:'Reading room',kind:'junction',x:500});
  assert.equal(result.name,'Updated library');assert.deepEqual(result.aliases,['CCF','Books']);assert.ok(!('x' in result));assert.ok(!('kind' in result));
  assert.throws(()=>locationChanges({name:' ',category:'Library'}));
  assert.throws(()=>locationChanges({name:'Library',category:'Library',aliases:'x'.repeat(121)}));
});

test('permission lookup failure removes privileged UI state and supports retry',async()=>{
  const states=[];
  let offline=false;
  const client=createAccountClient(config,{storage:memory(),onChange:state=>states.push(state),fetcher:async url=>{
    if(offline)throw new Error('offline');
    if(url.includes('grant_type=password'))return reply({access_token:testAccessToken(),refresh_token:'r',expires_in:3600,user:{id:'a'}});
    return reply([{user_id:'a'}]);
  }});
  await client.signIn('admin@example.test','test');
  offline=true;
  await assert.rejects(client.requireAdmin(),/verify administrator/);
  assert.equal(states.at(-1).admin,false);
  offline=false;
  await client.requireAdmin();
  assert.equal(states.at(-1).admin,true);
});
