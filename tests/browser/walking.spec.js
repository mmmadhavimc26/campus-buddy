import {test,expect} from '@playwright/test';
import {findRoute,routeCoordinates} from '../../src/graph.js';
import {locations,paths} from '../../src/data.js';

async function campus(page){
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={}'}));
  await page.goto('/?private=ignored#test');
  await page.locator('#search').fill('canteen');
  await page.locator('#directory [data-location="canteen"]').click();
}
test('Canteen offers a walking link, private destination share and shortest campus route',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'share',{value:async data=>window.payload=data}));
  await campus(page);
  const link=page.locator('#place-links a');
  await expect(link).toBeVisible();
  const url=new URL(await link.getAttribute('href'));
  expect(url.origin+url.pathname).toBe('https://www.google.com/maps/dir/');
  expect(Object.fromEntries(url.searchParams)).toEqual({api:'1',destination:'19.0225233,72.8562021',travelmode:'walking',dir_action:'navigate'});
  await page.locator('#place-links button').click();
  const shared=new URL(await page.evaluate(()=>window.payload.url));
  expect(shared.pathname).toBe('/maps/search/');
  expect(Object.fromEntries(shared.searchParams)).toEqual({api:'1',query:'19.0225233,72.8562021'});
  await page.locator('#navigate').click();
  await expect(page.locator('#route-result')).toContainText('Dijkstra route');
  await expect(page.locator('#destination')).toHaveValue('canteen');
  const best=findRoute(locations,paths,'gate','canteen','dijkstra');
  await expect(page.locator('.selected-route')).toHaveAttribute('points',routeCoordinates(locations,paths,best.route).join(' '));
  await page.locator('#step-free-only').check();
  await expect(page.locator('#route-result')).toContainText('No connected route');
  await page.locator('#destination').selectOption('gate');
  await expect(page.locator('#route-links')).toBeEmpty();
});
test('GPS suggests Library, confirms before routing and supports single-fix sharing',async({page,context})=>{
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude:19.0220494,longitude:72.8560737,accuracy:8});
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:undefined});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.copied=value}});
  });
  await campus(page);
  await page.locator('#navigate').click();
  await page.locator('#suggest-start').click();
  await expect(page.locator('#confirm-start')).toHaveText('Start at Library');
  await expect(page.locator('#start')).toHaveValue('gate');
  await page.locator('#confirm-start').click();
  await expect(page.locator('#start')).toHaveValue('library');
  await expect(page.locator('#route-result .route-steps li').first()).toHaveText('Library');
  await expect(page.locator('#route-result .route-steps li').last()).toHaveText('Canteen');
  await page.locator('#gps-open').click();
  await expect(page.locator('#share-fix')).toBeHidden();
  await page.locator('#track').click();
  await page.locator('#share-fix').click();
  expect(new URL(await page.evaluate(()=>window.copied)).searchParams.get('query')).toBe('19.0220494,72.8560737');
  await page.locator('#track').click();
  await expect(page.locator('#share-fix')).toBeHidden();
  await expect(page.locator('#fix-share-status')).toBeEmpty();
});
test('no inaccurate GPS snap and manual link fallback when sharing is unavailable',async({page,context})=>{
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude:19.0220494,longitude:72.8560737,accuracy:120});
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:undefined});
    Object.defineProperty(navigator,'clipboard',{value:undefined});
  });
  await campus(page);
  await page.locator('#navigate').click();
  await page.locator('#suggest-start').click();
  await expect(page.locator('#origin-hint')).toContainText('accuracy of ±120 m');
  await expect(page.locator('#confirm-start')).toBeHidden();
  await page.locator('#route-links button').click();
  await expect(page.locator('#route-links input')).toHaveValue(/google.com\/maps\/search/);
});
