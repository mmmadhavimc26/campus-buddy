import {test, expect} from '@playwright/test';

async function setup(page, key = 'browser-test-key') {
  await page.route('**/config.js', route => route.fulfill({contentType: 'text/javascript', body: `window.CAMPUS_CONFIG = ${JSON.stringify({googleMapsBrowserKey: key})};`}));
  await page.route('https://maps.googleapis.com/maps/api/js?**', route => {
    const callback = new URL(route.request().url()).searchParams.get('callback');
    return route.fulfill({contentType: 'text/javascript', body: `
      window.mapsCalls = [];
      window.google = {maps: {importLibrary: async name => {
        if (name === 'maps') return {Map: class {fitBounds() {}}};
        if (name === 'core') return {LatLngBounds: class {extend() {}}};
        if (name === 'routes') return {Route: {computeRoutes: async request => {
          window.mapsCalls.push(request);
          if (request.origin === 'No route') return {routes: []};
          if (request.origin === 'Delayed route') await new Promise(resolve => window.releaseRoute = resolve);
          return {routes: [{path: [{lat: 19.02, lng: 72.85}, {lat: 19.022, lng: 72.855}], distanceMeters: 920,
            durationMillis: 720000, warnings: ['Pedestrian access may vary.'],
            legs: [{steps: [{instructions: 'Walk toward VJTI', distanceMeters: 920}]}],
            createPolylines: () => [{setMap() {}}]}]};
        }}};
      }}};
      window[${JSON.stringify(callback)}]();`});
  });
  await page.goto('/');
  await page.getByRole('button', {name: 'Get to VJTI · Google Maps'}).click();
  return page.getByRole('dialog', {name: 'Get to VJTI'});
}

test('without a key, the external walking link works and the campus map remains usable', async ({page}) => {
  const dialog = await setup(page, '');
  await expect(dialog.getByRole('button', {name: 'Show walking route'})).toBeDisabled();
  await dialog.getByLabel('Starting address').fill('Matunga railway station, Mumbai');
  const link = new URL(await dialog.getByRole('link', {name: 'Open Google Maps'}).getAttribute('href'));
  expect(link.searchParams.get('origin')).toBe('Matunga railway station, Mumbai');
  expect(link.searchParams.get('destination')).toContain('Veermata');
  expect(link.searchParams.get('travelmode')).toBe('walking');
  await dialog.getByRole('button', {name: 'Close Google directions'}).click();
  await expect(page.locator('#campus-map')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Distance estimates', exact: true})).toHaveCount(0);
  await page.getByRole('tab', {name: 'Directions', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Find route', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Estimate distance', exact: true})).toHaveCount(0);
});

test('Google response renders the route, estimates, instructions and warnings; failed replacement clears it', async ({page}) => {
  const dialog = await setup(page);
  await dialog.getByLabel('Starting address').fill('Matunga railway station, Mumbai');
  await dialog.getByRole('button', {name: 'Show walking route'}).click();
  await expect(dialog.getByRole('status')).toHaveText('Google estimate: 920 m · about 12 min walking');
  await expect(page.locator('#google-map')).toBeVisible();
  await expect(page.locator('#google-steps')).toContainText('Walk toward VJTI (920 m)');
  await expect(page.locator('#google-warnings')).toContainText('Pedestrian access may vary.');
  expect((await page.evaluate(() => window.mapsCalls))[0]).toMatchObject({travelMode: 'WALKING', origin: 'Matunga railway station, Mumbai'});
  await dialog.getByLabel('Starting address').fill('No route');
  await expect(page.locator('#google-map')).toBeHidden();
  await dialog.getByRole('button', {name: 'Show walking route'}).click();
  await expect(dialog.getByRole('status')).toContainText('No walking route found');
  await expect(page.locator('#google-steps li')).toHaveCount(0);
  await expect(dialog.getByRole('button', {name: 'Show walking route'})).toBeEnabled();
});

test('late route responses cannot overwrite a changed starting address', async ({page}) => {
  const dialog = await setup(page);
  await dialog.getByLabel('Starting address').fill('Delayed route');
  await dialog.getByRole('button', {name: 'Show walking route'}).click();
  await expect.poll(() => page.evaluate(() => typeof window.releaseRoute)).toBe('function');
  await dialog.getByLabel('Starting address').fill('New starting address');
  await page.evaluate(() => window.releaseRoute());
  await expect(dialog.getByRole('status')).toBeEmpty();
  await expect(page.locator('#google-map')).toBeHidden();
});

test('current location is opt-in and used as the origin', async ({page, context}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude: 19.025, longitude: 72.85, accuracy: 20});
  const dialog = await setup(page);
  await expect(dialog.getByLabel('Starting address')).toHaveValue('');
  await dialog.getByRole('button', {name: 'Use my location'}).click();
  await expect(dialog.getByLabel('Starting address')).toHaveValue('19.025000,72.850000');
  await expect(dialog.getByRole('status')).toContainText('accuracy about 20 m');
  expect(await page.evaluate(() => window.mapsCalls)).toBeUndefined();
  await dialog.getByRole('button', {name: 'Show walking route'}).click();
  await expect(dialog.getByRole('status')).toContainText('Google estimate');
  expect((await page.evaluate(() => window.mapsCalls))[0].origin).toEqual({lat: 19.025, lng: 72.85});
});

test('denied location permission leaves manual address entry available', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {value: {getCurrentPosition: (_, failure) => failure({code: 1})}});
  });
  const dialog = await setup(page);
  await dialog.getByRole('button', {name: 'Use my location'}).click();
  await expect(dialog.getByRole('status')).toContainText('permission was denied');
  await expect(dialog.getByLabel('Starting address')).toBeEditable();
});

test('Google script load failure can be retried', async ({page}) => {
  const dialog = await setup(page);
  await page.route('https://maps.googleapis.com/maps/api/js?**', route => route.abort());
  await dialog.getByLabel('Starting address').fill('Matunga, Mumbai');
  await dialog.getByRole('button', {name: 'Show walking route'}).click();
  await expect(dialog.getByRole('status')).toContainText('Google Maps could not load');
  await expect(dialog.getByRole('button', {name: 'Show walking route'})).toBeEnabled();
});

test('configured preview routes to the Canteen pin and resets to campus on reopening',async({page})=>{
  await setup(page);
  await page.locator('#google-close').click();
  await page.locator('#directory [data-location="canteen"]').click();
  await page.locator('#place-links').getByText('Preview Google route',{exact:true}).click();
  await expect(page.locator('#google-title')).toHaveText('Walk to Canteen');
  await page.locator('#google-origin').fill('Matunga');
  await page.locator('#google-compute').click();
  await expect(page.locator('#google-status')).toContainText('920');
  expect(await page.evaluate(()=>window.mapsCalls[0].destination)).toEqual({lat:19.0225233,lng:72.8562021});
  await page.locator('#google-close').click();
  await page.locator('#google-open').click();
  const link=new URL(await page.locator('#google-external').getAttribute('href'));
  expect(link.searchParams.get('destination')).toContain('Veermata');
  expect(link.searchParams.has('origin')).toBe(false);
});

test('Football Ground preview uses the Google place and the chosen Canteen start',async({page})=>{
  await setup(page);
  await page.locator('#google-close').click();
  await page.getByRole('tab',{name:'Directions',exact:true}).click();
  await page.locator('#start').selectOption('canteen');
  await page.locator('#destination').selectOption('ground');
  const links=page.locator('#route-links');
  const external=new URL(await links.getByRole('link',{name:'Walk with Google Maps'}).getAttribute('href'));
  expect(external.searchParams.get('origin')).toBe('19.0225233,72.8562021');
  expect(external.searchParams.get('destination_place_id')).toBe('ChIJ_xTH6ybP5zsRW9q0eFDTt9M');
  await links.getByRole('button',{name:'Preview Google route'}).click();
  await expect(page.locator('#google-title')).toHaveText('Walk to Football Ground');
  await expect(page.getByLabel('Starting address')).toHaveValue('19.0225233,72.8562021');
  await page.locator('#google-compute').click();
  await expect(page.locator('#google-status')).toContainText('Google estimate');
  const [request]=await page.evaluate(()=>window.mapsCalls);
  expect(request).toMatchObject({origin:{lat:19.0225233,lng:72.8562021},destination:'places/ChIJ_xTH6ybP5zsRW9q0eFDTt9M'});
});
