import {test,expect} from '@playwright/test';
import {testAccessToken} from '../auth-fixtures.mjs';
import {locations,paths} from '../../src/data.js';
import {findRoute} from '../../src/graph.js';

async function demo(page){
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/');
  await expect(page.locator('#location-count')).toHaveText('31 places');
}
async function login(page,role){
  await page.locator('#login-open').click();
  await page.locator('#demo-'+role).click();
  await page.locator('#login-submit').click();
  await expect(page.locator('#account-label')).toHaveText('Demo '+role);
}
test('comparison uses the selected route, includes DFS and respects accessibility',async({page})=>{
  await demo(page);
  await page.locator('#compare-open').click();
  const cards=page.locator('#comparison article');
  await expect(cards).toHaveCount(3);
  for(const [i,method] of ['bfs','dfs','dijkstra'].entries()){
    const result=findRoute(locations,paths,'gate','library',method);
    await expect(cards.nth(i)).toContainText(result.route.length-1+' connections · Cost '+result.distance+' · '+result.visited.length+' visited');
  }
  await page.getByText('Show DFS route').click();
  await expect(page.locator('#route-result')).toContainText('DFS route');
  await expect(page.locator('.selected-route')).toBeVisible();
  await page.locator('#step-free-only').check();
  await page.locator('#compare-route').click();
  await expect(cards.filter({hasText:'No route'})).toHaveCount(3);
});
test('3D buildings rotate, tilt, zoom, reset and open the matching details',async({page})=>{
  await demo(page);
  await page.locator('#route-tab').click();
  await page.locator('#route-form button[type=submit]').click();
  await page.locator('#model-open').click();
  const base=page.locator('#scene polygon').first();
  const initial=await base.getAttribute('points');
  await expect(page.locator('#scene polyline').last()).toHaveAttribute('stroke','#1260bd');
  await page.locator('#turn-right').click();
  await expect(base).not.toHaveAttribute('points',initial);
  await page.locator('#tilt').press('ArrowRight');
  await page.locator('#magnify').press('ArrowRight');
  await page.locator('#model-reset').click();
  await expect(base).toHaveAttribute('points',initial);
  await page.screenshot({path:'test-results/3d-campus.png'});
  await page.locator('#scene g[aria-label="Library"]').press('Enter');
  await expect(page.locator('#building-card h2')).toHaveText('Library');
});
test('GPS is opt-in, plots moving fixes, clears on stop and close and handles denial',async({page})=>{
  await page.addInitScript(()=>{
    window.cleared=[];
    Object.defineProperty(navigator,'geolocation',{value:{
      watchPosition(ok,fail){window.sendFix=ok;window.deny=fail;return 0;},
      clearWatch(id){window.cleared.push(id);}
    }});
  });
  await demo(page);
  await page.locator('#gps-open').click();
  expect(await page.evaluate(()=>!!window.sendFix)).toBe(false);
  await page.locator('#track').click();
  await page.evaluate(()=>{for(const latitude of [19.0218,19.022])window.sendFix({coords:{latitude,longitude:72.85598,accuracy:8},timestamp:Date.now()});});
  await expect(page.locator('#nearest')).toContainText('Closest reference');
  await expect(page.locator('#gps-campus-map .gps-landmark-marker')).toBeVisible();
  await page.locator('#gps-target').selectOption('canteen');
  await expect(page.locator('#gps-target-distance')).toContainText('in a straight line to Canteen');
  await page.evaluate(()=>window.sendFix({coords:{latitude:19.022,longitude:72.85598,accuracy:120},timestamp:Date.now()}));
  await expect(page.locator('#nearest')).toContainText('accuracy is too low');
  await expect(page.locator('#gps-campus-map')).toBeHidden();
  await expect(page.locator('#trail polyline')).toHaveAttribute('points',/ .*,0$/);
  await page.locator('#track').click();
  await expect(page.locator('#trail')).toBeHidden();
  await page.locator('#track').click();
  await page.evaluate(()=>window.deny({code:1}));
  await expect(page.locator('#fix')).toContainText('denied');
  await page.locator('#track').click();
  await page.locator('#gps-close').click();
  await expect.poll(()=>page.evaluate(()=>window.cleared.length)).toBe(3);
});
test('demo lost property requires a pin and supports moderation, search, proof and handover',async({page,context})=>{
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude:19.0220494,longitude:72.8560737,accuracy:8});
  await demo(page);
  await page.locator('#lost-open').click();
  await expect(page.locator('#login-dialog')).toBeVisible();
  await page.locator('#login-close').click();
  await login(page,'student');
  await page.locator('#lost-open').click();
  await page.locator('#new-post > summary').click();
  await page.locator('#post-form select').selectOption('Found');
  for(const [name,value] of Object.entries({title:'Blue folder',place:'Library',description:'<b>Near the gate</b>'}))await page.locator('#post-form [name="'+name+'"]').fill(value);
  await page.locator('#post-form button[type=submit]').click();
  await expect(page.locator('#lost-post-status')).toHaveText('Place an item pin before submitting.');
  await page.locator('#lost-pin-gps').click();
  await expect(page.locator('#lost-pin-hint')).toContainText('Pin placed near Library');
  await expect(page.locator('#lost-pin-map .suggestion-pin')).toBeVisible();
  await page.locator('#post-form button[type=submit]').click();
  await expect(page.locator('#items')).toContainText('pending');
  await expect(page.locator('#items b')).toHaveCount(0);
  await expect(page.locator('#items').getByRole('button',{name:'Approve'})).toHaveCount(0);
  await page.locator('#lost-close').click();
  await page.locator('#logout').click();
  await login(page,'admin');
  await page.locator('#lost-open').click();
  await page.getByText('Approve',{exact:true}).click();
  await page.locator('#lost-filter').selectOption('Lost');
  await expect(page.locator('#items')).toContainText('No matching');
  await page.locator('#lost-filter').selectOption('Found');
  await page.locator('#lost-search').fill('folder');
  await page.locator('#items textarea').fill('Inside is a red sticker. Meet at library.');
  await page.getByText('Submit claim').click();
  await expect(page.locator('#items')).toContainText('red sticker');
  await page.locator('#lost-close').click();
  await page.locator('#logout').click();
  await login(page,'student');
  await page.locator('#lost-open').click();
  await expect(page.locator('#items')).toContainText('red sticker');
  await page.getByText('Confirm returned').click();
  await expect(page.locator('#items')).toContainText('returned');
  await expect(page.locator('#items button')).toHaveCount(0);
});
test('new tools fit a phone viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await demo(page);
  await login(page,'student');
  for(const id of ['model','compare','gps','lost']){
    await page.locator('#'+id+'-open').click();
    expect(await page.locator('#'+id+'-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.locator('#'+id+'-close').click();
  }
});

test('mocked shared board sends only permitted fields and recovers from unavailable migration',async({page})=>{
  const user={id:'moderator',email:'admin@example.test'};
  let ready=false,record,proof;
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={supabaseUrl:"https://lost.example",supabaseKey:"sb_publishable_test"}'}));
  await page.route('https://lost.example/**',r=>{
    const req=r.request(),path=new URL(req.url()).pathname;
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
    const send=(json,status=200)=>r.fulfill({headers,json,status});
    if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
    if(path.endsWith('/locations'))return send(locations);
    if(path.endsWith('/paths'))return send(paths);
    if(path.endsWith('/token'))return send({access_token:testAccessToken(),refresh_token:'mock',expires_in:3600,user});
    expect(req.headers().authorization).toBe('Bearer '+testAccessToken());
    if(path.endsWith('/admin_users'))return send([{user_id:user.id}]);
    if(path.endsWith('/current_account_type'))return send('visitor');
    if(!ready)return send({},404);
    if(path.endsWith('/lost_items')){
      if(req.method()==='POST'){
        expect(req.postDataJSON()).toEqual({title:'Notebook',place:'Library',description:'Green cover',kind:'Lost',map_x:512,map_y:380});
        record={...req.postDataJSON(),owner_id:user.id,id:'1',status:'pending',created_at:new Date().toISOString()};
        return send(null,201);
      }
      return send([...(record?[record]:[]),{id:'2',kind:'Lost',owner_id:'other',title:'Pencil case',place:'Gate',description:'Pink',status:'open',created_at:new Date().toISOString()}]);
    }
    if(path.endsWith('/change_lost_status')){
      expect(req.postDataJSON()).toEqual({p_id:'1',p_status:'open',p_previous:'pending'});
      record.status='open';return send('open');
    }
    if(path.endsWith('/item_claims')){
      if(req.method()==='POST'){
        proof=req.postDataJSON();
        return send(null,201);
      }
      return send(proof?[{...proof,claimant_id:user.id}]:[]);
    }
    return send({},404);
  });
  await page.goto('/');
  await page.locator('#login-open').click();
  await page.locator('#login-email').fill(user.email);
  await page.locator('#login-password').fill('test-only');
  await page.locator('#login-submit').click();
  await expect(page.locator('#admin-open')).toBeVisible();
  await page.locator('#lost-open').click();
  await expect(page.locator('#lost-status')).toContainText('migration');
  ready=true;
  await page.locator('#lost-refresh').click();
  await expect(page.locator('#items')).toContainText('Pencil case');
  await page.locator('#new-post > summary').click();
  await page.locator('#post-form [name=title]').fill('Notebook');
  await page.locator('#post-form [name=place]').fill('Library');
  await page.locator('#post-form textarea').fill('Green cover');
  await page.locator('#lost-pin-panel summary').click();
  await page.locator('#lost-pin-map svg').press('ArrowRight');
  await page.locator('#post-form button[type=submit]').click();
  await page.getByText('Approve',{exact:true}).click();
  await expect(page.locator('#items article').first()).toContainText('open');
  await page.getByRole('button',{name:'Show pin on map'}).click();
  const pin=page.getByRole('button',{name:'Lost · Notebook'});
  await expect(pin).toHaveAttribute('transform','translate(512,380)');
  await pin.press('Enter');
  await expect(page.locator('#items article').first()).toBeFocused();
  await page.locator('#lost-search').fill('pencil');
  await expect(pin).toHaveCount(0);
  await page.locator('#lost-search').fill('');
  await page.locator('#items textarea').fill('Meet by the north gate');
  await page.getByText('Report a match').click();
  await expect(page.locator('#items')).toContainText('Private response');
  expect(proof).toEqual({item_id:'2',proof:'Meet by the north gate'});
});
