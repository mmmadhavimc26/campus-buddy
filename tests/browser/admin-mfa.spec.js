import {test,expect} from '@playwright/test';
import {testAccessToken} from '../auth-fixtures.mjs';
import {locations,paths} from '../../src/data.js';

async function mockAuth(page,{administrator = true, registered = false, mainAdmin = false, newlyGranted = false} = {}) {
  const origin = 'https://campus-mfa.example';
  const user = {id:'test-account',email:'person@example.test'};
  const calls = [];
  const grants = [];
  const firstToken = testAccessToken('aal1','password');
  const verifiedToken = testAccessToken();
  const setupKey = 'JBSWY3DPEHPK3PXP';
  await page.route('**/config.js',route=>route.fulfill({contentType:'text/javascript',
    body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_mock'})};`}));
  await page.route(`${origin}/**`,route=>{
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = {'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type',
      'access-control-allow-methods':'GET,POST,DELETE'};
    const send = (json,status = 200) => route.fulfill({json,status,headers});
    if (request.method() === 'OPTIONS') return route.fulfill({status:204,headers});
    if (path === '/auth/v1/token') return send({user,access_token:firstToken,refresh_token:'first-refresh',expires_in:3600});
    if (path === '/auth/v1/logout') return send({});
    if (path === '/auth/v1/user') {
      return send({...user,factors:registered?[{id:'test-factor',factor_type:'totp',status:'verified',friendly_name:'My phone'}]:[]});
    }
    if (path === '/rest/v1/admin_users') return send(administrator?[{
      user_id:user.id,can_manage_admins:mainAdmin,prompt_for_admin_mfa:newlyGranted
    }]:[]);
    if (path === '/rest/v1/rpc/current_account_type') return send('visitor');
    if (path === '/rest/v1/rpc/campus_add_admin') {
      expect(request.headers().authorization).toBe('Bearer '+verifiedToken);
      const {p_email}=request.postDataJSON();
      grants.push(p_email);
      return send(true);
    }
    if (path === '/rest/v1/locations') return send(locations);
    if (path === '/rest/v1/paths') return send(paths);
    if (path.startsWith('/auth/v1/factors')) {
      calls.push(path);
      expect(request.headers().authorization).toBe('Bearer '+firstToken);
    }
    if (path === '/auth/v1/factors') {
      expect(request.postDataJSON().factor_type).toBe('totp');
      return send({id:'test-factor',type:'totp',totp:{secret:setupKey,uri:`otpauth://totp/Campus%20Buddy?secret=${setupKey}`}});
    }
    if (path.endsWith('/test-factor/challenge')) return send({id:'test-challenge'});
    if (path.endsWith('/test-factor/verify')) {
      expect(request.postDataJSON().challenge_id).toBe('test-challenge');
      if (request.postDataJSON().code !== '012345') return send({message:'Invalid TOTP code entered'},422);
      registered = true;
      return send({access_token:verifiedToken,refresh_token:'verified-refresh',expires_in:3600});
    }
    return send({},404);
  });
  return {user,calls,setupKey,grants};
}

async function signIn(page,user) {
  await page.goto('/');
  await page.locator('#login-open').click();
  await page.locator('#login-email').fill(user.email);
  await page.locator('#login-password').fill('test-password');
  await page.locator('#login-submit').click();
  await expect(page.locator('#account-label')).toHaveText(user.email);
}

test('administrator enrolls a factor and a wrong code keeps tools locked',async({page})=>{
  const {user,calls,setupKey} = await mockAuth(page);
  await signIn(page,user);
  await page.getByRole('button',{name:'Verify administrator'}).click();
  await expect(page.getByRole('img',{name:'Scan to set up your administrator authenticator'})).toBeVisible();
  await page.getByLabel('Six-digit authenticator code').fill('000000');
  await page.getByRole('button',{name:'Unlock admin tools'}).click();
  await expect(page.locator('#admin-mfa-status')).toHaveText('Invalid TOTP code entered');
  await expect(page.locator('#admin-dialog')).toBeHidden();
  await page.getByLabel('Six-digit authenticator code').fill('012345');
  await page.getByRole('button',{name:'Unlock admin tools'}).click();
  await expect(page.locator('#admin-dialog')).toBeVisible();
  await expect(page.locator('#admin-mfa-key')).toBeEmpty();
  expect(calls.filter(path=>path==='/auth/v1/factors')).toHaveLength(1);
  const session = await page.evaluate(()=>localStorage.getItem('vjti-session:https://campus-mfa.example'));
  expect(JSON.parse(session).refresh_token).toBe('verified-refresh');
  expect(session).not.toContain(setupKey);
  await page.reload();
  await expect(page.getByRole('button',{name:'Manage locations'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.locator('#admin-open')).toBeHidden();
});

test('an enrolled administrator verifies without enrolling again, and can cancel',async({page})=>{
  const {user,calls} = await mockAuth(page,{registered:true});
  await signIn(page,user);
  await page.getByRole('button',{name:'Verify administrator'}).click();
  await expect(page.getByLabel('Six-digit authenticator code')).toBeVisible();
  await expect(page.locator('#admin-mfa-setup')).toBeHidden();
  await page.getByRole('button',{name:'Close authenticator'}).click();
  await expect(page.locator('#admin-dialog')).toBeHidden();
  await page.getByRole('button',{name:'Verify administrator'}).click();
  await page.getByLabel('Six-digit authenticator code').fill('012345');
  await page.getByRole('button',{name:'Unlock admin tools'}).click();
  await expect(page.locator('#admin-dialog')).toBeVisible();
  await expect(page.locator('#add-admin')).toBeHidden();
  expect(calls).toEqual(['/auth/v1/factors/test-factor/challenge','/auth/v1/factors/test-factor/verify']);
});

test('the main admin can grant access after authenticator verification',async({page})=>{
  const {user,grants}=await mockAuth(page,{mainAdmin:true,registered:true});
  await signIn(page,user);
  await expect(page.locator('#add-admin')).toBeHidden();
  await page.getByRole('button',{name:'Verify administrator'}).click();
  await page.getByLabel('Six-digit authenticator code').fill('012345');
  await page.getByRole('button',{name:'Unlock admin tools'}).click();
  await page.getByRole('button',{name:'Add admin',exact:true}).click();
  await page.getByLabel('Account email').fill('new-admin@example.test');
  await page.getByRole('button',{name:'Grant admin access'}).click();
  await expect(page.locator('#grant-admin-status')).toContainText('Added new-admin@example.test.');
  expect(grants).toEqual(['new-admin@example.test']);
});

test('a newly granted administrator sees authenticator setup immediately after sign-in',async({page})=>{
  const {user,calls}=await mockAuth(page,{newlyGranted:true});
  await signIn(page,user);
  await expect(page.getByRole('img',{name:'Scan to set up your administrator authenticator'})).toBeVisible();
  await expect(page.locator('#admin-dialog')).toBeHidden();
  await page.getByLabel('Six-digit authenticator code').fill('012345');
  await page.getByRole('button',{name:'Unlock admin tools'}).click();
  await expect(page.locator('#admin-dialog')).toBeVisible();
  await expect(page.locator('#add-admin')).toBeHidden();
  expect(calls).toEqual(['/auth/v1/factors','/auth/v1/factors/test-factor/challenge','/auth/v1/factors/test-factor/verify']);
});

test('ordinary visitors can sign in and browse without an authenticator prompt',async({page})=>{
  const {user,calls} = await mockAuth(page,{administrator:false});
  await signIn(page,user);
  await expect(page.locator('#account-type')).toHaveText('Visitor');
  await expect(page.locator('#admin-open')).toBeHidden();
  await expect(page.locator('#admin-mfa-dialog')).toBeHidden();
  await expect(page.locator('#campus-map')).toBeVisible();
  expect(calls).toEqual([]);
});
