import {test,expect} from '@playwright/test';
import {testAccessToken} from '../auth-fixtures.mjs';
import {locations,paths} from '../../src/data.js';

async function setup(page,handle) {
  const origin='https://management.example';
  const user={id:'admin-id',email:'admin@example.test'};
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:`window.CAMPUS_CONFIG={supabaseUrl:"${origin}",supabaseKey:"sb_publishable_test"}`}));
  await page.route(origin+'/**',r=>{
    const req=r.request(), url=new URL(req.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer','access-control-allow-methods':'GET,POST,PATCH'};
    const send=(json,status=200)=>r.fulfill({json,status,headers});
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(url.pathname.endsWith('/token'))return send({access_token:testAccessToken(),refresh_token:'refresh',expires_in:3600,user});
    if(url.pathname.endsWith('/admin_users'))return send([{user_id:user.id}]);
    if(url.pathname.endsWith('/current_account_type'))return send('visitor');
    if(url.pathname.endsWith('/logout'))return send({});
    return handle({req,url,send}) ?? send(url.pathname.endsWith('/locations')?locations:paths);
  });
  await page.goto('/');
  return async ()=>{
    await page.locator('#login-open').click();
    await page.locator('#login-email').fill(user.email);
    await page.locator('#login-password').fill('test-password');
    await page.locator('#login-submit').click();
    await page.locator('#admin-open').click();
    await expect(page.locator('#admin-dialog')).toBeVisible();
  };
}

test('conflicts retain drafts and require current location and walkway versions',async({page})=>{
  let current={...locations[0],updated_at:'2026-12-15T12:00:00+00:00'};
  let path={...paths[0],id:42,step_free:null,is_closed:false};
  const writes=[];
  const login=await setup(page,({req,url,send})=>{
    const location=url.pathname.endsWith('/locations');
    if(req.method()==='GET')return send(location?[current,...locations.slice(1)]:[path]);
    const filters=Object.fromEntries(url.searchParams);
    writes.push(filters);
    if(location){
      if(filters.updated_at!=='eq.'+current.updated_at)return send([]);
      current={...current,...req.postDataJSON()};
      return send([current]);
    }
    if(filters.step_free!==(path.step_free===null?'is.null':'eq.'+path.step_free)||filters.is_closed!=='eq.'+path.is_closed)return send([]);
    path={...path,...req.postDataJSON()};
    return send([path]);
  });
  await login();
  current={...current,name:'Other edit',updated_at:'2026-12-15T12:01:00+00:00'};
  await page.locator('#edit-name').fill('My draft');
  await page.locator('#admin-save').click();
  await expect(page.locator('#admin-result')).toContainText('changed');
  await expect(page.locator('#edit-name')).toHaveValue('My draft');
  await page.locator('#admin-close').click();
  await page.locator('#admin-open').click();
  await expect(page.locator('#edit-name')).toHaveValue('Other edit');
  await page.locator('#edit-name').fill('Merged name');
  await page.locator('#admin-save').click();
  await expect(page.locator('#admin-result')).toContainText('Saved to Supabase');
  await page.locator('#path-status-open').click();
  await page.locator('#path-closed').check();
  await page.locator('#path-status-save').click();
  await expect(page.locator('#path-status-result')).toContainText('updated');
  await expect(page.locator('.campus-walkway.closed')).toHaveCount(1);
  path.step_free=true;
  await page.locator('#path-closed').uncheck();
  await page.locator('#path-status-save').click();
  await expect(page.locator('#path-status-result')).toContainText('changed');
  expect(writes.at(-1)).toEqual({id:'eq.42',is_closed:'eq.true',step_free:'is.null'});
  expect(path.is_closed).toBe(true);
  await page.locator('#path-status-close').click();
  await page.locator('#admin-close').click();
  current.updated_at=null;
  await page.locator('#admin-open').click();
  await page.locator('#admin-save').click();
  await expect(page.locator('#admin-result')).toContainText('Missing edit timestamp');
  expect(writes).toHaveLength(4);
});

test('cloud feedback retry, restricted fields, safe display and optimistic review',async({page})=>{
  let row,posts=0,conflict=true;
  const login=await setup(page,({req,send,url})=>{
    if(!url.pathname.endsWith('/feedback'))return;
    if(req.method()==='POST'){
      const item=req.postDataJSON();
      expect(Object.keys(item).sort()).toEqual(['location_id','message']);
      if(++posts===1)return send({},503);
      row={...item,id:'abc',status:'pending',created_at:new Date().toISOString(),review_version:0,admin_response:''};
      return send(null,201);
    }
    expect(req.headers().authorization).toBe('Bearer '+testAccessToken());
    if(req.method()==='PATCH'){
      expect(url.searchParams.get('review_version')).toBe('eq.0');
      expect(req.postDataJSON()).toEqual({status:'resolved',admin_response:'Checked on campus'});
      if(conflict)return send([]);
      row={...row,...req.postDataJSON(),review_version:1};
      return send([row]);
    }
    return send(url.searchParams.get('status')==='eq.'+row.status?[row]:[]);
  });
  await expect(page.locator('#reports-open')).toBeHidden();
  await page.locator('#feedback-open').click();
  await page.locator('#feedback-location').selectOption('library');
  const message='Check hours <b>today</b>';
  await page.locator('#feedback-message').fill(message);
  await page.locator('#feedback-submit').click();
  await expect(page.locator('#feedback-result')).toContainText('try again');
  await expect(page.locator('#feedback-message')).toHaveValue(message);
  await page.locator('#feedback-submit').click();
  await expect(page.locator('#feedback-result')).toHaveText('Report sent.');
  await page.locator('#feedback-close').click();
  await login();
  await page.locator('#reports-open').click();
  const list=page.locator('#reports-list');
  await expect(list).toContainText('Library');
  await expect(list).toContainText(message);
  await expect(list.locator('b')).toHaveCount(0);
  await list.locator('select').selectOption('resolved');
  await list.locator('textarea').fill('Checked on campus');
  await list.locator('button').click();
  await expect(list).toContainText('Could not save');
  await expect(list.locator('textarea')).toHaveValue('Checked on campus');
  conflict=false;
  await list.locator('button').click();
  await expect(page.locator('#reports-status')).toContainText('Review saved');
  await expect(list).toBeEmpty();
  expect(row.review_version).toBe(1);
  await page.locator('#reports-filter').selectOption('resolved');
  await expect(list.locator('textarea')).toHaveValue('Checked on campus');
  await page.locator('#reports-close').click();
  await expect(list).toBeEmpty();
});

test('demo inbox paginates legacy reports on mobile and persists review locally',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/');
  await page.evaluate(()=>localStorage.setItem('vjti-feedback',JSON.stringify(Array.from({length:21},(_,i)=>({message:'Report number '+i,created_at:new Date().toISOString()})))));
  await page.locator('#login-open').click();
  await page.locator('#demo-admin').click();
  await page.locator('#login-submit').click();
  await page.locator('#admin-open').click();
  await page.locator('#reports-open').click();
  const list=page.locator('#reports-list');
  await expect(list.locator('form')).toHaveCount(20);
  await page.locator('#reports-next').click();
  await expect(list.locator('form')).toHaveCount(1);
  await expect(list).toContainText('Report number 0');
  expect(await page.locator('#reports-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);
  await list.locator('select').selectOption('reviewed');
  await list.locator('button').click();
  await expect(page.locator('#reports-status')).toContainText('Review saved');
  await page.locator('#reports-filter').selectOption('reviewed');
  await expect(list.locator('form')).toHaveCount(1);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('vjti-feedback'))[0].status)).toBe('reviewed');
});
