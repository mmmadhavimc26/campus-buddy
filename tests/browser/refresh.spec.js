import {test,expect} from '@playwright/test';
import {locations} from '../../src/data.js';

test('refresh keeps route geometry, closures, history and report drafts consistent', async ({page})=>{
  const gate=locations.find(p=>p.id==='gate'), library=locations.find(p=>p.id==='library');
  const bend=(x)=>[[gate.x,gate.y],[x,300],[library.x,library.y]];
  let edges=[
    {from:'gate',to:'library',distance:1,points:bend(100),step_free:false},
    {from:'library',to:'gate',distance:9,points:bend(200).reverse(),step_free:true}
  ];
  let release;
  const focus=()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.route('**/config.js', r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={supabaseUrl:"https://refresh.example",supabaseKey:"sb_publishable_test"}'}));
  await page.route('https://refresh.example/**', async r=>{
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type'};
    const data=r.request().url().includes('/locations')?locations:edges;
    if(data===edges && release===null)await new Promise(resolve=>{release=resolve;});
    await r.fulfill({json:data,headers});
  });
  await page.goto('/?from=gate');
  await expect(page.locator('#data-status')).toContainText('Connected');
  await page.locator('#campus-map [data-location="library"]').click();
  await page.locator('#navigate').click();
  await page.locator('#route-form button[type=submit]').click();
  const line=page.locator('.selected-route');
  await expect(line).toHaveAttribute('points',/100,300/);
  await page.locator('#step-free-only').check();
  await expect(line).toHaveAttribute('points',/200,300/);
  await page.locator('#feedback-open').click();
  await page.locator('#feedback-location').selectOption('library');
  release=null;
  await focus();
  await expect.poll(()=>typeof release).toBe('function');
  edges=[];
  await focus();
  await expect(page.locator('#route-result')).toContainText('No connected route');
  const stale=page.waitForResponse(r=>r.url().includes('/paths'));
  release();
  await stale;
  await expect(page.locator('#feedback-location')).toHaveValue('library');
  await expect(page.locator('#building-card')).toBeHidden();
  await expect(line).toHaveCount(0);
  edges=[{from:'gate',to:'missing',distance:10}];
  await focus();
  await expect(page.locator('#map-warning')).toBeVisible();
  await expect(line).toHaveCount(0);
  edges=[{from:'gate',to:'library',distance:4,step_free:true}];
  await focus();
  await expect(line).toHaveCount(1);
  await expect(page.locator('#map-warning')).toBeHidden();
  await page.locator('#feedback-close').click();
  await page.locator('#swap').click();
  await expect(line).toHaveCount(0);
  await expect(page.locator('#route-result')).toBeEmpty();
});
