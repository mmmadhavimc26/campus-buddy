import {test, expect} from '@playwright/test';
import {paths} from '../../src/data.js';

test.beforeEach(async ({page}) => {
  await page.route('**/config.js', route => route.fulfill({contentType: 'text/javascript', body: 'window.CAMPUS_CONFIG = {};'}));
  await page.goto('/');
});

async function signInAdmin(page) {
  await page.getByRole('button', {name: 'Sign in'}).click();
  await page.getByRole('button', {name: 'Fill admin login'}).click();
  await page.getByRole('dialog', {name: 'Sign in'}).getByRole('button', {name: 'Sign in', exact: true}).click();
  await page.getByRole('button', {name: 'Manage locations'}).click();
}


test('an admin can close a walkway and users can filter to verified step-free routes', async ({page}) => {
  await signInAdmin(page);
  await page.getByRole('button', {name: 'Walkway access', exact: true}).click();
  await page.getByLabel('Temporarily closed').check();
  await page.getByRole('button', {name: 'Save walkway status'}).click();
  await expect(page.getByText('Path status saved in this browser.')).toBeVisible();
  await page.getByRole('button', {name: 'Close walkway management'}).click();
  await page.getByRole('button', {name: 'Close location management'}).click();
  await expect(page.locator('.campus-walkway.closed')).toHaveCount(1);
  await page.getByRole('tab', {name: 'Directions'}).click();
  await page.getByLabel('Verified step-free paths only').check();
  await page.getByRole('button', {name: 'Find route', exact: true}).click();
  await expect(page.locator('#route-result')).toContainText('No connected route with verified step-free paths');
});

test('publishing an approved suggestion makes it searchable and navigable', async ({page}) => {
  await page.getByRole('button', {name: 'Suggest a location'}).click();
  await page.getByLabel('Place name').fill('New Help Desk');
  const visitorPoint = await page.locator('.suggestion-map-picker').evaluate(map => {
    const screen = new DOMPoint(325, 455).matrixTransform(map.getScreenCTM());
    return {x: screen.x, y: screen.y};
  });
  await page.mouse.click(visitorPoint.x, visitorPoint.y);
  const pin = page.locator('.suggestion-pin');
  await expect(pin).toHaveCount(1);
  const [, x, y] = (await pin.getAttribute('transform')).match(/^translate\((\d+),(\d+)\)$/);
  // A click on the scaled map can round by several SVG units.
  expect(Math.abs(Number(x) - 325)).toBeLessThanOrEqual(4);
  expect(Math.abs(Number(y) - 455)).toBeLessThanOrEqual(4);
  await page.getByRole('button', {name: 'Send suggestion'}).click();
  await expect(page.getByText('Suggestion saved in this browser.')).toBeVisible();
  await page.getByRole('button', {name: 'Close location suggestion'}).click();
  await signInAdmin(page);
  await page.getByRole('button', {name: 'Missing-location requests'}).click();
  await page.getByRole('button', {name: 'Add to map', exact: true}).click();
  await expect(page.getByLabel('Map X')).toHaveValue(x);
  await expect(page.getByLabel('Map Y')).toHaveValue(y);
  await page.getByRole('button', {name: 'Pick position on map'}).click();
  const point = await page.locator('#campus-map').evaluate(map => {
    const screen = new DOMPoint(400, 550).matrixTransform(map.getScreenCTM());
    return {x: screen.x, y: screen.y};
  });
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole('dialog', {name: 'Add suggested place to map'})).toBeVisible();
  expect(Math.abs(Number(await page.getByLabel('Map X').inputValue()) - 400)).toBeLessThanOrEqual(2);
  expect(Math.abs(Number(await page.getByLabel('Map Y').inputValue()) - 550)).toBeLessThanOrEqual(2);
  await page.getByRole('combobox', {name: 'Connect to'}).selectOption('gate');
  await page.getByRole('button', {name: 'Publish place'}).click();
  await expect(page.getByText('Added to campus map')).toBeVisible();
  await page.getByRole('button', {name: 'Close location requests'}).click();
  await page.getByRole('button', {name: 'Close location management'}).click();
  await page.reload();
  await expect(page.locator('.published-pin')).toHaveCount(1);
  await page.getByRole('searchbox').fill('New Help Desk');
  await page.locator('#directory').getByRole('button', {name: /New Help Desk/}).click();
  await page.locator('#building-card').getByRole('button', {name: 'Directions'}).click();
  await page.getByRole('button', {name: 'Find route', exact: true}).click();
  await expect(page.locator('#route-result')).toContainText('New Help Desk');
  await expect(page.locator('.selected-route')).toBeVisible();
});

test('an administrator can add a location with a required pin without opening the visitor inbox',async({page})=>{
  await signInAdmin(page);
  await page.getByRole('button',{name:'Add location',exact:true}).click();
  const form=page.getByRole('dialog',{name:'Add a location',exact:true});
  await form.getByLabel('Place name').fill('Admin Help Desk');
  await form.getByRole('button',{name:'Continue to publish'}).click();
  await expect(form.getByRole('status')).toContainText('Place a pin');
  await form.getByRole('button',{name:'Drop a pin on the campus map'}).press('Enter');
  await form.getByRole('button',{name:'Continue to publish'}).click();
  await expect(page.getByRole('dialog',{name:'Add suggested place to map'})).toBeVisible();
  await expect(page.getByLabel('Map X')).toHaveValue('500');
  await page.getByRole('button',{name:'Pick position on map'}).click();
  const point=await page.locator('#campus-map').evaluate(map=>{
    const p=new DOMPoint(410,530).matrixTransform(map.getScreenCTM());return {x:p.x,y:p.y};
  });
  await page.mouse.click(point.x,point.y);
  await expect(page.getByRole('dialog',{name:'Missing-location requests'})).toBeHidden();
  await expect(page.getByRole('dialog',{name:'Add suggested place to map'})).toBeVisible();
  await page.getByLabel('Connect to',{exact:true}).selectOption('gate');
  await page.getByRole('button',{name:'Publish place'}).click();
  await expect(page.locator('#toast')).toContainText('Published Admin Help Desk');
  await page.getByRole('button',{name:'Close location management'}).click();
  await page.getByRole('searchbox').fill('Admin Help Desk');
  await expect(page.locator('#directory')).toContainText('Admin Help Desk');
  await page.reload();
  await page.getByRole('searchbox').fill('Admin Help Desk');
  await expect(page.locator('#directory')).toContainText('Admin Help Desk');
});

test('an admin can record a team measurement and the route shows its source', async ({page}) => {
  await signInAdmin(page);
  await page.getByRole('button',{name:'Walkway access',exact:true}).click();
  const edge=paths.findIndex(path=>path.from==='main'&&path.to==='admin');
  await page.getByLabel('Walkway',{exact:true}).selectOption(String(edge));
  await page.getByLabel('Distance measured by our team (m)').fill('24.75');
  await page.getByRole('button',{name:'Save walkway status'}).click();
  await expect(page.locator('#path-status-result')).toContainText('saved');
  await page.getByRole('button',{name:'Close walkway management'}).click();
  await page.getByRole('button',{name:'Close location management'}).click();
  await page.getByRole('tab',{name:'Directions',exact:true}).click();
  await page.locator('#start').selectOption('main');
  await page.locator('#destination').selectOption('admin');
  await page.getByRole('button',{name:'Find route',exact:true}).click();
  await expect(page.locator('.route-summary')).toContainText('24.75');
  await expect(page.locator('.route-summary')).toContainText('Measured by us');
  await expect(page.getByRole('heading',{name:'Walking directions'})).toBeVisible();
});
