import {test,expect} from '@playwright/test';
import {locations,paths} from '../../src/data.js';

async function fixture(context,{email='student@mc.vjti.ac.in',type='student',enabled=true}={}){
  const origin='https://google-login-fixture.example';
  const user={id:'oauth-user',email,user_metadata:{role:'admin',account_type:'student'}};
  const calls=[];
  await context.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_test'})};`}));
  await context.route(origin+'/**',r=>{
    const req=r.request(),url=new URL(req.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
    const send=json=>r.fulfill({json,headers});
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    calls.push(url.pathname);
    if(url.pathname==='/auth/v1/settings')return send({external:{google:enabled}});
    if(url.pathname==='/auth/v1/authorize'){
      expect(url.searchParams.get('code_challenge_method')).toBe('s256');
      const redirect=new URL(url.searchParams.get('redirect_to'));
      redirect.searchParams.set('code','test-authorization-code');
      return r.fulfill({status:302,headers:{location:redirect.href}});
    }
    if(url.pathname==='/auth/v1/token'){
      expect(req.postDataJSON().code_verifier).toHaveLength(43);
      expect(req.postDataJSON().auth_code).toBe('test-authorization-code');
      return send({access_token:'supabase-session',refresh_token:'refresh',expires_in:3600});
    }
    if(url.pathname==='/auth/v1/user')return send(user);
    if(url.pathname==='/auth/v1/logout')return send({});
    if(url.pathname==='/rest/v1/admin_users')return send([]);
    if(url.pathname==='/rest/v1/rpc/current_account_type')return send(type);
    if(url.pathname==='/rest/v1/locations')return send(locations);
    if(url.pathname==='/rest/v1/paths')return send(paths);
    return r.fulfill({status:404,headers});
  });
  return calls;
}

test('Google callback signs in a student, preserves gate link, removes code and restores after reload',async({page,context})=>{
  await fixture(context);
  await page.goto('/?from=gate');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await expect(page.locator('#account-label')).toHaveText('student@mc.vjti.ac.in');
  await expect(page.locator('#account-type')).toHaveText('Student');
  await expect(page.locator('#admin-open')).toBeHidden();
  await expect(page).toHaveURL('http://localhost:5176/?from=gate');
  await expect(page.locator('#start')).toHaveValue('gate');
  await page.reload();
  await expect(page.locator('#account-type')).toHaveText('Student');
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.locator('#account-type')).toBeHidden();
});

test('personal Google accounts receive visitor classification with no admin controls',async({page,context})=>{
  await fixture(context,{email:'visitor@gmail.com',type:'visitor'});
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await expect(page.locator('#account-type')).toHaveText('Visitor');
  await expect(page.locator('#account-label')).toHaveText('visitor@gmail.com');
  await expect(page.locator('#admin-open')).toBeHidden();
});

test('disabled Google provider, cancellation and unsolicited codes keep email sign-in available',async({page,context})=>{
  const calls=await fixture(context,{enabled:false});
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await expect(page.locator('#login-result')).toContainText('not available yet');
  await expect(page.locator('#login-submit')).toBeEnabled();
  await page.goto('/?oauth=google&code=unrequested-code');
  await expect(page.locator('#login-result')).toContainText('expired or started in another tab');
  expect(calls).not.toContain('/auth/v1/token');
  await expect(page).toHaveURL('http://localhost:5176/');
  await page.goto('/?oauth=google&error=access_denied');
  await expect(page.locator('#login-result')).toContainText('cancelled or declined');
  await expect(page.locator('#account-label')).toBeEmpty();
});
