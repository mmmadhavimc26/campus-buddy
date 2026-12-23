import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {paths} from '../../src/data.js';

test.beforeEach(async ({page})=>{
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.CAMPUS_CONFIG={};'}));
  await page.goto('/?source=preview#ignored');
  await expect(page.locator('#location-count')).toHaveText('31 places');
});

async function login(page,role) {
  await page.locator('#login-open').click();
  await page.locator('#demo-'+role).click();
  await page.locator('#login-submit').click();
  await expect(page.locator('#account-label')).toHaveText('Demo '+role);
}

test('gate QR downloads as SVG and the destination excludes other URL data',async({page,baseURL})=>{
  await page.locator('#gate-qr-open').click();
  await expect(page.locator('#gate-qr-link')).toHaveAttribute('href',baseURL+'/?from=gate');
  const downloading=page.waitForEvent('download');
  await page.locator('#gate-qr-download').click();
  const file=await downloading;
  expect(file.suggestedFilename()).toMatch(/\.svg$/);
  const svg=await readFile(await file.path(),'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('<path');
  await page.locator('#gate-qr-close').click();
  await page.locator('#site-qr-open').click();
  await expect(page.locator('#gate-qr-link')).toHaveAttribute('href',baseURL+'/');
  await expect(page.getByRole('img',{name:'QR code for the Campus Buddy website'})).toBeVisible();
  await expect(page.locator('#gate-qr-download')).toHaveAttribute('download','campus-buddy-website-qr.svg');
});

test('keyboard selection, nearby facility links, search shortcut and map credits work',async({page})=>{
  await page.locator('#campus-map [data-location="mechanical"]').press('Enter');
  await expect(page.locator('#building-card h2')).toContainText('Mechanical');
  await page.locator('.nearby [data-location="library"]').click();
  await expect(page.locator('#building-card h2')).toHaveText('Library');
  await page.locator('#close-card').click();
  await page.keyboard.press('/');
  await expect(page.locator('#search')).toBeFocused();
  await page.locator('#about-open').click();
  await expect(page.locator('#about-dialog')).toContainText('CC BY-SA 3.0');
  await page.locator('#about-close').click();
  await expect(page.locator('#about-dialog')).toBeHidden();
});

test('open place card reflects the current account when switching between guest and student',async({page})=>{
  await page.locator('#directory [data-location="library"]').click();
  await page.locator('#favorite').click();
  await expect(page.locator('#favorite')).toHaveText('Remove from saved');
  await login(page,'student');
  await expect(page.locator('#recent')).toBeEmpty();
  await expect(page.locator('#directory [data-location="library"] .location-arrow')).toBeEmpty();
  await expect(page.locator('#favorite')).toHaveText('Save place',{timeout:2500});
  await page.locator('#logout').click();
  await expect(page.locator('#favorite')).toHaveText('Remove from saved');
  await page.locator('#favorite').click();
  await page.reload();
  await page.locator('#saved-toggle').click();
  await expect(page.locator('#directory')).toContainText('No places found');
});

test('closing and reopening the gate path updates the active trip and persists across reload',async({page})=>{
  await login(page,'admin');
  await page.locator('#route-tab').click();
  await page.locator('#route-form button[type=submit]').click();
  await expect(page.locator('.selected-route')).toHaveCount(1);
  for(const closed of [true,false]){
    await page.locator('#admin-open').click();
    await page.locator('#path-status-open').click();
    await page.locator('#path-status-edge').selectOption(String(paths.findIndex(p=>p.from==='gate')));
    await page.locator('#path-closed').setChecked(closed);
    await page.locator('#path-status-save').click();
    await expect(page.locator('#path-status-result')).toContainText('saved');
    await page.locator('#path-status-close').click();
    await page.locator('#admin-close').click();
    await expect(page.locator('.selected-route')).toHaveCount(closed?0:1);
  }
  await page.reload();
  await expect(page.locator('.campus-walkway.closed')).toHaveCount(0);
});

test('newly added demo location can be edited and found by its updated alias after reload',async({page})=>{
  await login(page,'admin');
  await page.locator('#admin-open').click();
  await page.locator('#admin-add-location').click();
  await page.locator('#suggestion-name').fill('Demo help centre');
  await page.locator('.suggestion-map-picker').press('Enter');
  await page.locator('#suggestion-submit').click();
  await page.locator('#publish-location-save').click();
  await expect(page.locator('#publish-location-dialog')).toBeHidden();
  await page.locator('#admin-close').click();
  await page.locator('#admin-open').click();
  await page.locator('#admin-location').selectOption({label:'Demo help centre'});
  await page.locator('#edit-aliases').fill('New student support');
  await page.locator('#edit-room').fill('Room 15');
  await page.locator('#edit-facilities').fill('Help desk');
  await page.locator('#admin-save').click();
  await expect(page.locator('#admin-result')).toContainText('Saved');
  await page.reload();
  await page.locator('#search').fill('New student support');
  await page.locator('#directory .location').click();
  await expect(page.locator('#building-card')).toContainText('Room 15');
  await expect(page.locator('.facilities')).toContainText('Help desk');
});
