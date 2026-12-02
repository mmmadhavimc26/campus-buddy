import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/');
});

test('distance estimates include floors, allow connected-building scenarios and require unknown floors',async({page})=>{
  await page.getByRole('button',{name:'Distance estimates',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Campus distance estimates'});
  await expect(dialog.getByRole('status')).toContainText('125–195 m, including 3 floor levels');
  await expect(page.locator('#estimate-breakdown')).toContainText('Ground travel allowance: 93–122 m. Stair travel: 24–42 m. Corridor allowance: 10–30 m.');
  await expect(dialog.getByLabel('Starting room floor')).toHaveValue('3');
  await expect(dialog.getByLabel('Destination room floor')).toHaveValue('0');
  await expect(dialog.getByLabel('From landmark').locator('option')).toHaveCount(11);
  await dialog.getByLabel('To landmark').selectOption('library');
  await expect(dialog.getByRole('status')).toContainText('70–130 m, including 4 floor levels');
  await dialog.getByLabel('Floor connection').selectOption('direct');
  await expect(dialog.getByRole('status')).toContainText('55–100 m, including 2 floor levels');
  await dialog.getByLabel('To landmark').selectOption('civil');
  await expect(dialog.getByLabel('Destination room floor')).toHaveValue('');
  await expect(dialog.getByRole('status')).toContainText('Select the room floor at both ends');
  await expect(page.locator('#estimate-breakdown')).toBeEmpty();
  await dialog.getByLabel('Destination room floor').fill('2');
  await expect(dialog.getByRole('status')).toContainText('including 1 floor level');
  await dialog.getByLabel('Destination room floor').fill('-1');
  await expect(dialog.getByRole('status')).toContainText('floor from 0 to 20');
  await dialog.getByRole('button',{name:'Close distance estimates'}).click();
  await expect(page.locator('#campus-map')).toBeVisible();
  await page.getByRole('tab',{name:'Directions',exact:true}).click();
  await page.getByRole('button',{name:'Estimate distance',exact:true}).click();
  await expect(dialog).toBeVisible();
});

test('distance calculator fits a phone screen',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Distance estimates',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Campus distance estimates'});
  await expect(dialog.getByRole('status')).toContainText('125–195');
  expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
});
