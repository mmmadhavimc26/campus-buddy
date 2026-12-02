import {test,expect} from '@playwright/test';
import {locations} from '../../src/data.js';

test('Dijkstra chooses lower total length and responds to step-free filtering',async({page})=>{
  const origin='https://route-method.example';
  let closed=false;
  const edges=[
    {from:'gate',to:'library',distance:100,distance_verified:true,step_free:true},
    {from:'gate',to:'main',distance:10,distance_verified:true,step_free:false},
    {from:'main',to:'library',distance:10,distance_verified:true,step_free:true}
  ];
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:`window.CAMPUS_CONFIG=${JSON.stringify({supabaseUrl:origin,supabaseKey:'sb_publishable_test'})};`}));
  await page.route(origin+'/**',r=>{
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'};
    const url=new URL(r.request().url());
    return r.fulfill({json:url.pathname.endsWith('/locations')?locations:edges.map(p=>({...p,is_closed:closed&&p.from==='gate'&&p.to==='main'})),headers});
  });
  await page.goto('/');
  await expect(page.locator('#data-status')).toContainText('Connected');
  await page.getByRole('tab',{name:'Directions',exact:true}).click();
  await page.getByLabel('Starting point',{exact:true}).selectOption('gate');
  await page.getByLabel('Destination',{exact:true}).selectOption('library');
  await page.getByRole('button',{name:'Find route',exact:true}).click();
  await expect(page.locator('#route-result .route-summary strong').first()).toHaveText('100 m');
  await expect(page.locator('#route-result')).not.toContainText('Security Office');
  await page.getByLabel('Route method').selectOption('dijkstra');
  await expect(page.locator('#route-result')).toContainText('Dijkstra route');
  await expect(page.locator('#route-result')).toContainText('Security Office');
  await expect(page.locator('#route-result .route-summary strong').first()).toHaveText('20 m');
  closed=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#route-result .route-summary strong').first()).toHaveText('100 m');
  await expect(page.locator('#route-result')).toContainText('Dijkstra route');
  closed=false;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#route-result .route-summary strong').first()).toHaveText('20 m');
  await page.getByLabel('Verified step-free paths only').check();
  await expect(page.locator('#route-result .route-summary strong').first()).toHaveText('100 m');
  await expect(page.locator('#route-result')).not.toContainText('Security Office');
  await page.getByLabel('Verified step-free paths only').uncheck();
  await page.getByLabel('Route method').selectOption('bfs');
  await expect(page.locator('#route-result')).toContainText('BFS route');
  await expect(page.locator('#route-result .route-summary strong').first()).toHaveText('100 m');
});

test('unmeasured Dijkstra routes do not acquire measured distance or walking-time claims',async({page})=>{
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/');
  await page.getByRole('tab',{name:'Directions',exact:true}).click();
  await page.getByLabel('Route method').selectOption('dijkstra');
  await page.getByRole('button',{name:'Find route',exact:true}).click();
  await expect(page.locator('#route-result')).toContainText('Dijkstra route');
  await expect(page.locator('#route-result')).toContainText('Walking time unavailable');
  await expect(page.locator('#route-result .route-summary')).toHaveCount(0);
  await expect(page.locator('.selected-route')).toBeVisible();
});
