import {mapPoint} from './suggestion-pin.js';

export function mountPublishLocation({account, rpc, cloud, getGraph, read, save, onPublished, show2D}) {
  const $ = id => document.getElementById(id);
  const dialog = $('publish-location-dialog');
  const status = $('publish-location-status');
  let request, choosing = false, reopenRequests = false;

  function setPosition({map_x: x, map_y: y}) {
    $('publish-x').value = x;
    $('publish-y').value = y;
    const nearest = getGraph().locations.reduce((best, place) =>
      Math.hypot(place.x - x, place.y - y) < Math.hypot(best.x - x, best.y - y) ? place : best);
    $('publish-anchor').value = nearest.id;
  }

  function endPicking(reopen = true) {
    choosing = false;
    $('publish-map-hint').hidden = true;
    if (!reopen || !account.state().admin) return;
    if (!$('admin-dialog').open) $('admin-dialog').showModal();
    if (reopenRequests) {
      if (!$('requests-dialog').open) $('requests-dialog').showModal();
      $('requests-refresh').click();
    }
    dialog.showModal();
  }

  $('publish-location-close').onclick = () => dialog.close();
  $('publish-pick').onclick = () => {
    dialog.close();
    $('requests-dialog').close();
    $('admin-dialog').close();
    show2D();
    choosing = true;
    $('publish-map-hint').hidden = false;
    $('publish-map-hint').scrollIntoView({block: 'nearest'});
  };
  $('publish-pick-cancel').onclick = () => endPicking();
  $('campus-map').addEventListener('click', event => {
    if (!choosing) return;
    event.stopPropagation();
    const transform = $('campus-map').getScreenCTM();
    if (!transform) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    const position = mapPoint(point.x, point.y);
    if (!position) return;
    setPosition(position);
    endPicking();
  });

  $('publish-location-form').onsubmit = async event => {
    event.preventDefault();
    const button = $('publish-location-save');
    if (!request || button.disabled) return;
    button.disabled = true;
    status.textContent = 'Publishing location…';
    try {
      await account.requireAdmin();
      const category = $('publish-category').value.trim();
      const x = Number($('publish-x').value), y = Number($('publish-y').value);
      const anchor = getGraph().locations.find(place => place.id === $('publish-anchor').value);
      if (!category || !anchor || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1000 || y < 0 || y > 760) throw new Error('Choose a valid position, category and connection.');
      if (cloud) {
        const publishedId = await rpc('publish_location_suggestion', {p_request: request.id, p_x: x, p_y: y, p_connect_to: anchor.id, p_category: category});
        await onPublished(publishedId);
      } else {
        const id = `suggested-${request.id}`;
        const location = {id, name: request.name, category, x, y, width: 20, height: 20, kind: 'location', floor: request.floor, description: request.details,
          building_id: request.building || id, facilities: [], aliases: []};
        const path = {from: anchor.id, to: id, distance: Math.max(1, Math.hypot(x - anchor.x, y - anchor.y)), distance_verified: false};
        const published = read('vjti-demo-published-locations', {});
        published[request.id] = {location, path};
        if (!save('vjti-demo-published-locations', published)) throw new Error('Browser storage is unavailable.');
        onPublished({location, path});
      }
      dialog.close();
      $('requests-refresh').click();
    } catch (error) { status.textContent = error.message || 'Could not publish the location.'; }
    finally { button.disabled = false; }
  };

  return {
    open(row) {
      request = row;
      reopenRequests = $('requests-dialog').open;
      $('publish-location-form').reset();
      $('publish-location-name').textContent = row.name;
      status.textContent = '';
      $('publish-anchor').replaceChildren(...getGraph().locations.map(place => {
        const option = document.createElement('option');
        option.value = place.id;
        option.textContent = place.kind === 'junction' ? `${place.name} (${place.id})` : place.name;
        return option;
      }));
      const pin = mapPoint(row.map_x, row.map_y);
      if (pin) setPosition(pin);
      dialog.showModal();
    },
    accountChanged() {
      if (account.state().admin) return;
      endPicking(false);
      if (dialog.open) dialog.close();
    }
  };
}
