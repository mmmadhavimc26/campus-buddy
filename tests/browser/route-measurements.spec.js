import {test,expect} from '@playwright/test';
import {locations} from '../../src/data.js';
import {testAccessToken} from '../auth-fixtures.mjs';

test('a route total is shared in both directions and excluded from a different path',async({page})=>{
  const origin='https://measurements.example';
  const user={id:'campus-admin',email:'admin@example.test'};
  const edges=[
    {from:'canteen',to:'ground',distance:120,distance_verified:false,step_free:false},
    {from:'canteen',to:'library',distance:75,distance_verified:false,step_free:true},
    {from:'library',to:'ground',distance:80,distance_verified:false,step_free:true}
  ];
  const stored=new Map();
  let savedKey;
  await page.route('**/config.js',route=>route.fulfill({contentType:'text/javascript',
    body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_test'})};`}));
  await page.route(origin+'/**',route=>{
    const request=route.request();
    const url=new URL(request.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
    const send=(json,status=200)=>route.fulfill({headers,json,status});
    if(request.method()==='OPTIONS')return route.fulfill({headers,status:204});
    if(url.pathname.endsWith('/locations'))return send(locations);
    if(url.pathname.endsWith('/paths'))return send(edges);
    if(url.pathname.endsWith('/token'))return send({access_token:testAccessToken(),refresh_token:'mock',expires_in:3600,user});
    if(url.pathname.endsWith('/admin_users'))return send([{user_id:user.id}]);
    if(url.pathname.endsWith('/current_account_type'))return send('visitor');
    if(url.pathname.endsWith('/logout'))return send({});
    if(url.pathname.endsWith('/campus_route_measurements')){
      if(request.method()==='POST'){
        expect(request.headers().authorization).toBe('Bearer '+testAccessToken());
        expect(request.headers().prefer).toContain('resolution=merge-duplicates');
        expect(url.searchParams.get('on_conflict')).toBe('path_key');
        const row=request.postDataJSON();
        expect(row.metres).toBe(147.5);
        expect(row.geometry).toHaveLength(2);
        savedKey=row.path_key;
        stored.set(savedKey,row);
        return send(null,201);
      }
      const row=stored.get(url.searchParams.get('path_key')?.slice(3));
      return send(row?[row]:[]);
    }
    return send({},404);
  });
  await page.goto('/');
  await expect(page.locator('#data-status')).toContainText('Connected');
  await page.locator('#login-open').click();
  await page.locator('#login-email').fill(user.email);
  await page.locator('#login-password').fill('fixture-password');
  await page.locator('#login-submit').click();
  await expect(page.locator('#account-label')).toHaveText(user.email);
  await page.getByRole('tab',{name:'Directions',exact:true}).click();
  await page.locator('#start').selectOption('canteen');
  await page.locator('#destination').selectOption('ground');
  const routeButton=page.getByRole('button',{name:'Find route',exact:true});
  await routeButton.click();
  await page.getByRole('button',{name:'Record measured total'}).click();
  await page.getByLabel('Measured route total (m)').fill('147.5');
  await page.getByRole('button',{name:'Save route measurement'}).click();
  await expect(page.locator('#route-measurement-status')).toHaveText('Route measurement saved.');
  await page.getByRole('button',{name:'Close route measurement'}).click();
  await expect(page.locator('#route-distance')).toContainText('147.5 m');
  await expect(page.locator('#route-distance')).toContainText('Measured by us');
  await page.locator('#logout').click();
  await expect(page.locator('#record-route-total')).toBeHidden();
  await page.locator('#swap').click();
  await routeButton.click();
  await expect(page.locator('#route-distance')).toContainText('147.5 m');
  stored.get(savedKey).geometry[0][0]+=10;
  await routeButton.click();
  await expect(page.locator('#route-distance')).toContainText('Distance not measured');
  stored.get(savedKey).geometry[0][0]-=10;
  await routeButton.click();
  await expect(page.locator('#route-distance')).toContainText('Measured by us');
  await page.getByLabel('Verified step-free paths only').check();
  await expect(page.locator('#route-distance')).toContainText('Distance not measured');
  await expect(page.locator('#route-result .route-steps')).toContainText('Library');
});
