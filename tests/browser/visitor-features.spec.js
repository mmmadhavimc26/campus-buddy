import {test, expect} from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.route('**/config.js', route => route.fulfill({contentType: 'text/javascript', body: 'window.CAMPUS_CONFIG = {};'}));
  await page.goto('/');
});

test('the gate QR opens public directions with the starting point set', async ({page}) => {
  await page.getByRole('button', {name: 'Gate QR code'}).click();
  const dialog = page.getByRole('dialog', {name: 'Main Gate QR code'});
  const image = dialog.getByRole('img', {name: /QR code/});
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
  await expect(dialog.getByRole('link', {name: 'Download QR code'})).toBeVisible();
  await dialog.getByRole('link', {name: 'Open directions link'}).click();
  await expect(page.getByRole('tab', {name: 'Directions'})).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('combobox', {name: 'Starting point'})).toHaveValue('gate');
  await expect(page.getByRole('button', {name: 'Sign in'})).toBeVisible();
});

test('a visitor suggestion reaches the admin inbox and can be marked reviewed', async ({page}) => {
  await page.getByRole('button', {name: 'Suggest a location'}).click();
  const form = page.getByRole('dialog', {name: 'Suggest a missing location'});
  await form.getByLabel('Place name').fill('Visitor Help Desk');
  await form.getByLabel('Building').fill('Main Gate');
  await form.getByLabel('Floor or room').fill('Ground floor');
  const picker = form.getByRole('button', {name: 'Drop a pin on the campus map'});
  await picker.press('Enter');
  await expect(picker.locator('.suggestion-pin')).toHaveAttribute('transform', 'translate(500,380)');
  await form.getByRole('button', {name: 'Remove pin'}).click();
  await expect(picker.locator('.suggestion-pin')).toHaveCount(0);
  await picker.press('ArrowRight');
  await expect(picker.locator('.suggestion-pin')).toHaveAttribute('transform', 'translate(512,380)');
  await form.getByRole('button', {name: 'Send suggestion'}).click();
  await expect(form.getByRole('status')).toHaveText('Suggestion saved in this browser.');
  await form.getByRole('button', {name: 'Close location suggestion'}).click();
  await expect(page.getByRole('button', {name: 'Manage locations'})).toBeHidden();

  await page.getByRole('button', {name: 'Sign in'}).click();
  await page.getByRole('button', {name: 'Fill admin login'}).click();
  await page.getByRole('dialog', {name: 'Sign in'}).getByRole('button', {name: 'Sign in', exact: true}).click();
  await page.getByRole('button', {name: 'Manage locations'}).click();
  await page.getByRole('button', {name: 'Missing-location requests'}).click();
  const inbox = page.getByRole('dialog', {name: 'Missing-location requests'});
  await expect(inbox.getByRole('heading', {name: 'Visitor Help Desk'})).toBeVisible();
  await inbox.getByText('View suggested pin', {exact: true}).click();
  await expect(inbox.locator('.suggestion-pin')).toHaveAttribute('transform', 'translate(512,380)');
  await expect(inbox.getByRole('status')).toHaveText('1 pending · 0 reviewed');
  await inbox.getByRole('button', {name: 'Mark reviewed'}).click();
  await expect(inbox.getByRole('status')).toHaveText('0 pending · 1 reviewed');
});

test('suggestions require a pin and zoomed clicks retain campus coordinates', async ({page}) => {
  await page.getByRole('button', {name: 'Suggest a location'}).click();
  const form = page.getByRole('dialog', {name: 'Suggest a missing location'});
  await form.getByLabel('Place name').fill('Zoom test desk');
  await form.getByRole('button', {name: 'Send suggestion'}).click();
  await expect(form.getByRole('status')).toHaveText('Place a pin on the map before sending your suggestion.');
  expect(await page.evaluate(() => localStorage.getItem('vjti-location-suggestions'))).toBeNull();
  const picker = form.getByRole('button', {name: 'Drop a pin on the campus map'});
  await form.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await expect(picker).toHaveAttribute('viewBox', '250 190 500 380');
  await form.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await expect(form.getByRole('button', {name: 'Zoom in', exact: true})).toBeDisabled();
  const coords = await picker.evaluate(map => {
    const p = new DOMPoint(520, 400).matrixTransform(map.getScreenCTM());
    return {x: p.x, y: p.y};
  });
  await page.mouse.click(coords.x, coords.y);
  await expect(picker.locator('.suggestion-pin')).toHaveAttribute('transform', 'translate(520,400)');
  const beforeDrag = await picker.getAttribute('viewBox');
  await page.mouse.move(coords.x, coords.y);
  await page.mouse.down();
  await page.mouse.move(coords.x + 40, coords.y + 20, {steps: 5});
  await page.mouse.up();
  expect(await picker.getAttribute('viewBox')).not.toBe(beforeDrag);
  await expect(picker.locator('.suggestion-pin')).toHaveAttribute('transform', 'translate(520,400)');
  await form.getByRole('button', {name: 'Reset view'}).click();
  await expect(picker).toHaveAttribute('viewBox', '0 0 1000 760');
  await expect(picker.locator('.suggestion-pin')).toHaveAttribute('transform', 'translate(520,400)');
  await form.getByRole('button', {name: 'Remove pin'}).click();
  await form.getByRole('button', {name: 'Send suggestion'}).click();
  await expect(form.getByRole('status')).toHaveText('Place a pin on the map before sending your suggestion.');
  await picker.press('Enter');
  await form.getByRole('button', {name: 'Send suggestion'}).click();
  await expect(form.getByRole('status')).toHaveText('Suggestion saved in this browser.');
  const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('vjti-location-suggestions')));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({map_x: 500, map_y: 380});
});
