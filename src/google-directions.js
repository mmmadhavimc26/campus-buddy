const campus = 'Veermata Jijabai Technological Institute, Matunga, Mumbai';

function routeOrigin(value) {
  const coordinates = value.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!coordinates) return value;
  const lat = Number(coordinates[1]);
  const lng = Number(coordinates[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? {lat, lng} : value;
}

export function mountGoogleDirections(config) {
  const $ = id => document.getElementById(id);
  const dialog = $('google-dialog');
  const status = $('google-status');
  const key = config.googleMapsBrowserKey;
  let mapsPromise, map, destination=campus, destinationPin;
  let lines = [];
  let revision = 0;
  let callbackId = 0;

  function clearRoute() {
    lines.forEach(line => line.setMap(null));
    lines = [];
    $('google-map').hidden = true;
    $('google-steps').replaceChildren();
    $('google-warnings').replaceChildren();
  }
  function invalidate() {
    revision++;
    clearRoute();
    $('google-compute').disabled = !key;
    $('google-locate').disabled = false;
    status.textContent = '';
  }
  function loadMaps() {
    if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
    if (mapsPromise) return mapsPromise;
    mapsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const callback = `__campusMapsReady${++callbackId}`;
      const url = new URL('https://maps.googleapis.com/maps/api/js');
      url.search = new URLSearchParams({key, loading: 'async', callback, v: 'weekly'});
      let finished = false;
      const timer = setTimeout(() => finish(new Error('Google Maps did not respond. Check your connection and retry.')), 15000);
      function finish(error) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        window[callback] = () => {};
        if (error) { script.remove(); reject(error); }
        else resolve(window.google.maps);
      }
      window[callback] = () => finish();
      window.gm_authFailure = () => {
        invalidate();
        status.textContent = 'Google Maps rejected the key. Check billing, enabled APIs, and website restrictions.';
        finish(new Error(status.textContent));
      };
      script.onerror = () => finish(new Error('Google Maps could not load. Check your connection and retry.'));
      script.src = url.href;
      document.head.append(script);
    }).catch(error => { mapsPromise = undefined; throw error; });
    return mapsPromise;
  }
  function updateLink() {
    const url = new URL('https://www.google.com/maps/dir/');
    url.search = new URLSearchParams({api: '1', destination: destinationPin?.placeId?destinationPin.name:typeof destination==='string'?destination:destination.lat+','+destination.lng, travelmode: 'walking'});
    if (destinationPin?.placeId) url.searchParams.set('destination_place_id',destinationPin.placeId);
    const origin = $('google-origin').value.trim();
    if (origin) url.searchParams.set('origin', origin);
    $('google-external').href = url.href;
  }
  $('google-origin').oninput = () => { invalidate(); updateLink(); };
  $('google-open').onclick = () => open();
  function open(name,pin,start) {
    destinationPin=pin;
    destination=pin?.placeId?'places/'+pin.placeId:pin?{lat:pin.latitude,lng:pin.longitude}:campus;
    $('google-title').textContent=pin?'Walk to '+name:'Get to VJTI';
    $('google-map').setAttribute('aria-label',$('google-title').textContent);
    $('google-origin').value=start?start.latitude+','+start.longitude:'';
    updateLink();
    $('google-config-note').hidden = Boolean(key);
    $('google-compute').disabled = !key;
    dialog.showModal();
  };
  $('google-close').onclick = () => dialog.close();
  dialog.addEventListener('close', invalidate);
  $('google-locate').onclick = () => {
    invalidate();
    const request = revision;
    if (!navigator.geolocation) { status.textContent = 'Location is unavailable. Enter your starting address instead.'; return; }
    $('google-locate').disabled = true;
    status.textContent = 'Getting your location…';
    navigator.geolocation.getCurrentPosition(position => {
      if (request !== revision || !dialog.open) return;
      const {latitude, longitude, accuracy} = position.coords;
      $('google-origin').value = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
      updateLink();
      status.textContent = `Location selected (accuracy about ${Math.round(accuracy)} m). Choose Show walking route to continue.`;
      $('google-locate').disabled = false;
    }, error => {
      if (request !== revision || !dialog.open) return;
      status.textContent = error.code === 1 ? 'Location permission was denied. Enter your starting address instead.' : 'Could not get your location. Enter your starting address instead.';
      $('google-locate').disabled = false;
    }, {enableHighAccuracy: true, timeout: 10000, maximumAge: 60000});
  };
  $('google-form').onsubmit = async event => {
    event.preventDefault();
    if (!key || $('google-compute').disabled) return;
    const origin = $('google-origin').value.trim();
    if (!origin) { status.textContent = 'Enter your starting address.'; return; }
    invalidate();
    const request = revision;
    $('google-compute').disabled = true;
    status.textContent = 'Finding a walking route…';
    try {
      const maps = await loadMaps();
      const [{Map}, {Route}, {LatLngBounds}] = await Promise.all(['maps', 'routes', 'core'].map(name => maps.importLibrary(name)));
      if (request !== revision || !dialog.open) return;
      const {routes} = await Route.computeRoutes({origin: routeOrigin(origin), destination, travelMode: 'WALKING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'legs', 'warnings']});
      if (request !== revision || !dialog.open) return;
      const route = routes?.[0];
      if (!route?.path?.length) throw new Error('No walking route found. Try a nearby street or station.');
      $('google-map').hidden = false;
      map ??= new Map($('google-map'), {center: route.path[0], zoom: 15, streetViewControl: false, mapTypeControl: true});
      lines = route.createPolylines();
      lines.forEach(line => line.setMap(map));
      const bounds = new LatLngBounds();
      route.path.forEach(point => bounds.extend(point));
      map.fitBounds(bounds);
      const distance = Number.isFinite(route.distanceMeters) ? `${Math.round(route.distanceMeters).toLocaleString()} m` : 'Distance unavailable';
      const duration = Number.isFinite(route.durationMillis) ? `about ${Math.ceil(route.durationMillis / 60000)} min walking` : 'Walking time unavailable';
      status.textContent = `Google estimate: ${distance} · ${duration}`;
      for (const warning of route.warnings ?? []) {
        const p = document.createElement('p');
        p.textContent = warning;
        $('google-warnings').append(p);
      }
      for (const step of (route.legs ?? []).flatMap(leg => leg.steps ?? [])) {
        if (!step.instructions) continue;
        const li = document.createElement('li');
        li.textContent = step.instructions;
        if (Number.isFinite(step.distanceMeters)) li.textContent += ` (${Math.round(step.distanceMeters)} m)`;
        $('google-steps').append(li);
      }
    } catch (error) {
      if (request !== revision || !dialog.open) return;
      clearRoute();
      status.textContent = `${error.message || 'Could not load a route.'} You can also open Google Maps.`;
    } finally {
      if (request === revision) $('google-compute').disabled = false;
    }
  };
  return key ? open : null;
}
