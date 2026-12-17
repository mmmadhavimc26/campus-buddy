import {test,expect} from '@playwright/test';
import {testAccessToken} from '../auth-fixtures.mjs';
import {locations,paths} from '../../src/data.js';

test('guest and administrator see separate review and publication states across contexts',async({page,browser,baseURL})=>{
  const guest=await browser.newPage({baseURL});
  const user={id:'admin',email:'admin@example.test'};
  let draft,place,edge,failRefresh=false;
  try{
    for(const tab of [page,guest]){
      await tab.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={supabaseUrl:"https://shared.example",supabaseKey:"sb_publishable_test"}'}));
      await tab.route('https://shared.example/**',r=>{
        const req=r.request(),path=new URL(req.url()).pathname;
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type,prefer','access-control-allow-methods':'GET,POST,PATCH'};
        const send=(json,status=200)=>r.fulfill({json,status,headers});
        if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
        if(path.endsWith('/locations')){
          if(tab===page && failRefresh){failRefresh=false;return send({},503);}
          return send(place?[...locations,place]:locations);
        }
        if(path.endsWith('/paths'))return send(edge?[...paths,edge]:paths);
        if(path.endsWith('/token'))return send({access_token:testAccessToken(),refresh_token:'test',expires_in:3600,user});
        if(path.endsWith('/location_suggestions')&&req.method()==='POST'){
          expect(req.headers().prefer).toBe('return=minimal');
          draft={...req.postDataJSON(),id:'test',status:'pending'};
          return send(null,201);
        }
        if(req.headers().authorization!=='Bearer '+testAccessToken())return send({},403);
        if(path.endsWith('/admin_users'))return send([{user_id:user.id}]);
        if(path.endsWith('/current_account_type'))return send('visitor');
        if(path.endsWith('/location_suggestions')){
          if(req.method()==='PATCH')draft.status=req.postDataJSON().status;
          return send([draft]);
        }
        if(path.endsWith('/publish_location_suggestion')){
          const data=req.postDataJSON();
          place={...locations[0],id:'suggested-test',name:draft.name,x:data.p_x,y:data.p_y,category:data.p_category,building_id:'new'};
          edge={from:data.p_connect_to,to:place.id,distance:10};
          draft.published_location_id=place.id;
          failRefresh=true;
          return send(place.id);
        }
        return send({},404);
      });
      await tab.goto('/');
      await expect(tab.locator('#data-status')).toContainText('Connected');
    }
    await guest.locator('#suggestion-open').click();
    await guest.locator('#suggestion-name').fill('Campus test desk');
    await guest.locator('.suggestion-map-picker').press('ArrowRight');
    await guest.locator('#suggestion-submit').click();
    await expect(guest.locator('#suggestion-status')).toContainText('sent for review');
    await guest.locator('#suggestion-close').click();
    await page.locator('#login-open').click();
    await page.locator('#login-email').fill(user.email);
    await page.locator('#login-password').fill('test-password');
    await page.locator('#login-submit').click();
    await page.locator('#admin-open').click();
    await page.locator('#requests-open').click();
    await page.getByRole('button',{name:'Mark reviewed'}).click();
    await expect(page.locator('#requests-status')).toContainText('1 reviewed');
    await guest.reload();
    await expect(guest.locator('#data-status')).toContainText('Connected');
    await guest.locator('#search').fill('Campus test desk');
    await expect(guest.locator('#directory')).toContainText('No places');
    await page.getByRole('button',{name:'Add to map'}).click();
    await expect(page.locator('#publish-x')).toHaveValue('512');
    await page.locator('#publish-anchor').selectOption('gate');
    await page.locator('#publish-location-save').click();
    await expect(page.locator('#toast')).toContainText('Published. Refresh');
    await expect(page.locator('#publish-location-dialog')).toBeHidden();
    await guest.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(guest.locator('#directory .location')).toHaveCount(1);
    await expect(guest.locator('#admin-open')).toBeHidden();
    await expect(guest.locator('.published-pin')).toHaveAttribute('cx','512');
    await guest.locator('#directory .location').click();
    await guest.locator('#navigate').click();
    await guest.locator('#route-form button[type=submit]').click();
    await expect(guest.locator('#route-result')).toContainText('Campus test desk');
  }finally{await guest.close();}
});
