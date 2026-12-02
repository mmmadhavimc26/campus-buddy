import {test, expect} from '@playwright/test';
import {locations, paths} from '../../src/data.js';

const origin='https://signup-fixture.example';
async function fixture(context, {autoConfirm=false}={}) {
  const calls=[];
  const user={id:'ordinary-user',email:'visitor@example.test',user_metadata:{role:'admin'}};
  await context.route('**/config.js', r=>r.fulfill({contentType:'text/javascript',body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_test'})};`}));
  await context.route(origin+'/**', r=>{
    const request=r.request(), url=new URL(request.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
    const send=(json,status=200)=>r.fulfill({json,status,headers});
    if(request.method()==='OPTIONS') return r.fulfill({status:204,headers});
    if(url.pathname==='/rest/v1/locations')return send(locations);
    if(url.pathname==='/rest/v1/paths')return send(paths);
    if(url.pathname==='/rest/v1/admin_users')return send([]);
    if(url.pathname==='/auth/v1/signup') {
      calls.push({path:url.pathname,query:url.searchParams.get('redirect_to'),body:request.postDataJSON()});
      return send(autoConfirm?{access_token:'unused-registration-token',user}:user);
    }
    if(url.pathname==='/auth/v1/token') {
      const body=request.postDataJSON();
      if(body.password==='incorrect-password')return send({msg:'Invalid login credentials'},400);
      return send({access_token:'verified-session',refresh_token:'refresh',expires_in:3600,user});
    }
    if(url.pathname==='/auth/v1/user') return send(user);
    if(url.pathname==='/auth/v1/logout')return send({});
    return send({message:'Unexpected request'},404);
  });
  return calls;
}

test('register, confirm prompt, real password sign-in, restore and logout preserve ordinary access', async ({page,context}) => {
  const calls=await fixture(context);
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Create an account',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Create an account',exact:true});
  await dialog.getByLabel('Email',{exact:true}).fill('visitor@example.test');
  await dialog.getByLabel('Password',{exact:true}).fill('Test-password-123');
  await dialog.getByLabel('Confirm password').fill('Different-password');
  await dialog.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(dialog.getByRole('status')).toHaveText('The passwords do not match.');
  expect(calls).toHaveLength(0);
  await dialog.getByLabel('Confirm password').fill('Test-password-123');
  await dialog.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(dialog.getByRole('status')).toContainText('Check your email');
  expect(calls).toHaveLength(1);
  expect(calls[0].query).toBe('http://localhost:5176/?account=confirm');
  expect(calls[0].body).toEqual({email:'visitor@example.test',password:'Test-password-123'});
  await expect(dialog.getByLabel('Password',{exact:true})).toHaveValue('');
  await dialog.getByRole('button',{name:'Back to sign in'}).click();
  await page.getByRole('dialog', {name:'Sign in',exact:true}).getByLabel('Password',{exact:true}).fill('incorrect-password');
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-result')).toContainText('Invalid login credentials');
  await page.getByRole('dialog', {name:'Sign in',exact:true}).getByLabel('Password',{exact:true}).fill('Test-password-123');
  await page.locator('#login-submit').click();
  await expect(page.locator('#account-label')).toHaveText('visitor@example.test');
  await expect(page.locator('#admin-open')).toBeHidden();
  await page.reload();
  await expect(page.locator('#account-label')).toHaveText('visitor@example.test');
  await expect(page.locator('#admin-open')).toBeHidden();
  const saved=await page.evaluate(()=>Object.values(localStorage).join(' '));
  expect(saved).not.toContain('Test-password-123');
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.locator('#login-open')).toBeVisible();
});

test('confirmation return removes tokens from URL and requires password login', async ({page,context}) => {
  await fixture(context);
  await page.goto('/?account=confirm#from=ignored&access_token=untrusted&refresh_token=untrusted&type=signup');
  await expect(page).toHaveURL('http://localhost:5176/');
  await expect(page.getByRole('dialog',{name:'Sign in',exact:true})).toBeVisible();
  await expect(page.locator('#login-result')).toContainText('Sign in with your email and password');
  await expect(page.locator('#admin-open')).toBeHidden();
  expect(await page.evaluate(()=>Object.values(localStorage).join(' '))).not.toContain('untrusted');
});

test('expired confirmation and email delivery failures remain recoverable', async ({page,context}) => {
  await fixture(context);
  await page.goto('/?account=confirm#error=access_denied&error_description=expired');
  await expect(page.locator('#login-result')).toContainText('expired');
  await expect(page).toHaveURL('http://localhost:5176/');
  await page.getByRole('button',{name:'Create an account',exact:true}).click();
  await page.route(origin+'/auth/v1/signup?**',r=>r.fulfill({status:429,json:{msg:'Email rate limit exceeded'},headers:{'access-control-allow-origin':'*'}}));
  const dialog=page.getByRole('dialog',{name:'Create an account',exact:true});
  await dialog.getByLabel('Email',{exact:true}).fill('visitor@example.test');
  await dialog.getByLabel('Password',{exact:true}).fill('Test-password-123');
  await dialog.getByLabel('Confirm password').fill('Test-password-123');
  await dialog.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(dialog.getByRole('status')).toContainText('Email rate limit exceeded');
  await expect(dialog.getByRole('button',{name:'Create account',exact:true})).toBeEnabled();
});

test('auto-confirm registration asks the user to sign in; demo mode hides registration', async ({page,context}) => {
  await fixture(context,{autoConfirm:true});
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Create an account',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Create an account',exact:true});
  await dialog.getByLabel('Email',{exact:true}).fill('visitor@example.test');
  await dialog.getByLabel('Password',{exact:true}).fill('Test-password-123');
  await dialog.getByLabel('Confirm password').fill('Test-password-123');
  await dialog.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(dialog.getByRole('status')).toContainText('Account created. Return to sign in');
  await expect(page.locator('#account-label')).toBeEmpty();
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.locator('#signup-open')).toBeHidden();
});
