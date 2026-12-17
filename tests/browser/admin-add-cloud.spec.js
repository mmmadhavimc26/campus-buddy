import {test,expect} from '@playwright/test';
import {testAccessToken} from '../auth-fixtures.mjs';
import {locations,paths,layoutVersion} from '../../src/data.js';

test('cloud admin creation saves a pinned draft then publishes and resets stale search filters',async({page})=>{
  const origin='https://admin-add.example';
  const user={id:'admin-user',email:'admin@example.test'};
  let row, published, edge, inserted=0;
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_test'})};`}));
  await page.route(origin+'/**',r=>{
    const request=r.request(),url=new URL(request.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
    const send=json=>r.fulfill({json,headers});
    if(request.method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(url.pathname==='/auth/v1/token')return send({access_token:testAccessToken(),refresh_token:'refresh',expires_in:3600,user});
    if(url.pathname==='/rest/v1/admin_users')return send([{user_id:user.id}]);
    if(url.pathname==='/rest/v1/rpc/current_account_type')return send('visitor');
    if(url.pathname==='/rest/v1/locations')return send(published?[...locations,published]:locations);
    if(url.pathname==='/rest/v1/paths')return send(edge?[...paths,edge]:paths);
    if(url.pathname==='/rest/v1/location_suggestions'&&request.method()==='POST'){
      expect(request.headers().prefer).toBe('return=representation');
      row={...request.postDataJSON(),id:'new-draft',status:'pending'};inserted++;
      return send([row]);
    }
    if(url.pathname==='/rest/v1/rpc/publish_location_suggestion'){
      const p=request.postDataJSON();
      expect(p.p_request).toBe('new-draft');
      published={id:'suggested-new-draft',name:row.name,category:p.p_category,x:p.p_x,y:p.p_y,width:20,height:20,layout_version:layoutVersion,kind:'location',description:'',aliases:[],facilities:[]};
      edge={from:p.p_connect_to,to:published.id,distance:10,distance_verified:false};
      return send(published.id);
    }
    if(url.pathname==='/rest/v1/location_suggestions')return send([{...row,published_location_id:published?.id}]);
    return r.fulfill({status:404,headers});
  });
  await page.goto('/');
  await page.getByRole('searchbox').fill('Nothing matches this');
  await page.getByRole('button',{name:'Saved places',exact:true}).click();
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  const login=page.getByRole('dialog',{name:'Sign in',exact:true});
  await login.getByLabel('Email',{exact:true}).fill(user.email);
  await login.getByLabel('Password',{exact:true}).fill('a-test-password');
  await login.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Manage locations'}).click();
  await page.getByRole('button',{name:'Add location',exact:true}).click();
  const form=page.getByRole('dialog',{name:'Add a location',exact:true});
  await form.getByLabel('Place name').fill('Cloud Office');
  await form.getByRole('button',{name:'Drop a pin on the campus map'}).press('Enter');
  await form.getByRole('button',{name:'Continue to publish'}).click();
  await page.getByRole('button',{name:'Publish place'}).click();
  await expect(page.locator('#toast')).toContainText('Published Cloud Office');
  expect(inserted).toBe(1);
  expect(row).toMatchObject({name:'Cloud Office',map_x:500,map_y:380});
  await page.getByRole('button',{name:'Close location management'}).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.locator('#directory')).toContainText('Cloud Office');
  await page.locator('#building-card').getByRole('button',{name:'Directions',exact:true}).click();
  await page.getByRole('button',{name:'Find route',exact:true}).click();
  await expect(page.locator('#route-result')).toContainText('Cloud Office');
});
