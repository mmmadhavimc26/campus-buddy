import {test, expect} from '@playwright/test';
import {testAccessToken} from '../auth-fixtures.mjs';
import {locations, paths} from '../../src/data.js';

test('a returning QR visitor stays signed in across tabs and sign-out reaches both tabs', async ({page, context}) => {
  await context.route('**/config.js', r => r.fulfill({contentType:'text/javascript', body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/');
  await page.getByRole('button', {name:'Sign in', exact:true}).click();
  await page.getByRole('button', {name:'Fill student login'}).click();
  await page.locator('#login-submit').click();
  await expect(page.locator('#account-label')).toHaveText('Demo student');
  const scanned = await context.newPage();
  await scanned.goto('/?from=gate');
  await expect(scanned.locator('#account-label')).toHaveText('Demo student');
  await expect(scanned.locator('#start')).toHaveValue('gate');
  await expect(scanned.getByRole('tab', {name:'Directions', exact:true})).toHaveAttribute('aria-selected','true');
  await scanned.reload();
  await expect(scanned.locator('#account-label')).toHaveText('Demo student');
  await page.getByRole('button', {name:'Sign out'}).click();
  await expect(scanned.getByRole('button', {name:'Sign in', exact:true})).toBeVisible();
  await scanned.reload();
  await expect(scanned.getByRole('button', {name:'Sign in', exact:true})).toBeVisible();
});

test('cloud QR restores and refreshes the session, and closures reroute visitors', async ({page, context}) => {
  const origin='https://mvp-test.example';
  let closed=false, refreshes=0, revoked=false;
  const user={id:'admin-1',email:'admin@example.test'};
  await context.route('**/config.js', r=>r.fulfill({contentType:'text/javascript',body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_test'})};`}));
  await context.route(origin+'/**', r=>{
    const req=r.request(), url=new URL(req.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
    const send=json=>r.fulfill({json,headers});
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(url.pathname==='/auth/v1/token') {
      if(url.searchParams.get('grant_type')==='refresh_token')refreshes++;
      return send({access_token:testAccessToken(),refresh_token:'test-refresh',expires_in:3600,user});
    }
    if(url.pathname==='/auth/v1/user')return send(user);
    if(url.pathname==='/auth/v1/logout')return send({});
    if(url.pathname==='/rest/v1/admin_users')return send(revoked?[]:[{user_id:user.id}]);
    if(url.pathname==='/rest/v1/locations')return send(locations);
    if(url.pathname==='/rest/v1/paths')return send(paths.map(p=>({...p,is_closed:closed})));
    return r.fulfill({status:404,headers});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('dialog', {name:'Sign in',exact:true}).getByLabel('Email',{exact:true}).fill(user.email);
  await page.getByRole('dialog', {name:'Sign in',exact:true}).getByLabel('Password',{exact:true}).fill('test-password');
  await page.locator('#login-submit').click();
  await expect(page.locator('#admin-open')).toBeVisible();
  await page.evaluate(origin=>{
    const key='vjti-session:'+origin, session=JSON.parse(localStorage.getItem(key));
    session.expires_at=0;
    localStorage.setItem(key,JSON.stringify(session));
  },origin);
  const scanned=await context.newPage();
  await scanned.goto('/?from=gate');
  await expect(scanned.locator('#account-label')).toHaveText(user.email);
  await expect(scanned.locator('#admin-open')).toBeVisible();
  expect(refreshes).toBe(1);
  await scanned.getByRole('button',{name:'Find route',exact:true}).click();
  await expect(scanned.locator('.selected-route')).toHaveCount(1);
  closed=true;
  await scanned.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(scanned.locator('#route-result')).toContainText('No connected route');
  await expect(scanned.locator('.selected-route')).toHaveCount(0);
  closed=false;
  await scanned.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(scanned.locator('.selected-route')).toHaveCount(1);
  revoked=true;
  await scanned.locator('#admin-open').click();
  await expect(scanned.locator('#admin-open')).toBeHidden();
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(scanned.locator('#login-open')).toBeVisible();
});
