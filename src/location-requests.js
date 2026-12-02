import {mountSuggestionPin, showSuggestionPin} from './suggestion-pin.js';

const storageKey = 'vjti-location-suggestions';
const table = 'location_suggestions';

export function mountLocationRequests({account, api, cloud, read, save, getGraph, onPublish}) {
  const $ = id => document.getElementById(id);
  const form = $('suggestion-form');
  const suggestionDialog = $('suggestion-dialog');
  const requestsDialog = $('requests-dialog');
  const list = $('requests-list');
  const status = $('requests-status');
  const pinPanel = $('suggestion-pin-panel');
  let adminCreation = false;
  const pin = mountSuggestionPin({
    panel: pinPanel, container: $('suggestion-map-container'), hint: $('suggestion-pin-hint'),
    clear: $('suggestion-pin-clear'), getGraph
  });

  function openSuggestion(asAdmin = false) {
    adminCreation = asAdmin;
    $('suggestion-title').textContent = asAdmin ? 'Add a location' : 'Suggest a missing location';
    $('suggestion-submit').textContent = asAdmin ? 'Continue to publish' : 'Send suggestion';
    $('suggestion-status').textContent = '';
    $('suggestion-mode').textContent = asAdmin
      ? 'Enter the place details and set its pin. Next, choose a category and walkway connection to publish it.'
      : cloud ? 'A campus map administrator will review your suggestion.' : 'Demo mode. Suggestions stay on this browser.';
    suggestionDialog.showModal();
    pinPanel.open = true;
  }
  $('suggestion-open').onclick = () => openSuggestion();
  $('admin-add-location').onclick = async () => {
    try { await account.requireAdmin(); openSuggestion(true); }
    catch (error) { $('admin-result').textContent = error.message; }
  };
  $('suggestion-close').onclick = () => suggestionDialog.close();

  form.onsubmit = async event => {
    event.preventDefault();
    const submit = $('suggestion-submit');
    if (submit.disabled) return;
    const fields = ['name', 'building', 'floor', 'details'];
    const suggestion = Object.fromEntries(fields.map(field => [field, $(`suggestion-${field}`).value.trim()]));
    Object.assign(suggestion, pin.value());
    if (!suggestion.name) {
      $('suggestion-status').textContent = 'Enter the name of the place.';
      $('suggestion-name').focus();
      return;
    }
    if (!pin.value()) {
      $('suggestion-status').textContent = 'Place a pin on the map before sending your suggestion.';
      pinPanel.open = true;
      requestAnimationFrame(() => $('suggestion-map-container').querySelector('svg')?.focus());
      return;
    }

    submit.disabled = true;
    $('suggestion-status').textContent = 'Sending suggestion…';
    try {
      let row;
      if (adminCreation) await account.requireAdmin();
      if (cloud) {
        const response = await api(table, {method: 'POST', headers: {Prefer: adminCreation ? 'return=representation' : 'return=minimal'}, body: JSON.stringify(suggestion)});
        if (adminCreation) {
          if (!Array.isArray(response) || response.length !== 1) throw new Error('The new location draft could not be loaded. Check the requests inbox before trying again.');
          row = response[0];
        }
      } else {
        row = {...suggestion, id: crypto.randomUUID(), status: 'pending', created_at: new Date().toISOString()};
        if (!save(storageKey, [row, ...read(storageKey, [])])) throw new Error('Storage unavailable');
      }
      form.reset();
      pin.reset();
      pinPanel.open = false;
      if (adminCreation) {
        suggestionDialog.close();
        onPublish(row);
        return;
      }
      $('suggestion-status').textContent = cloud
        ? 'Suggestion sent for review. It will appear in search after an administrator publishes it.'
        : 'Suggestion saved in this browser.';
    } catch {
      $('suggestion-status').textContent = 'Could not send the suggestion. Your entries are still here. Try again.';
    } finally {
      submit.disabled = false;
    }
  };

  async function markReviewed(row, button) {
    button.disabled = true;
    try {
      await account.requireAdmin();
      if (cloud) {
        const rows = await api(`${table}?id=eq.${encodeURIComponent(row.id)}&status=eq.pending`, {
          method: 'PATCH', headers: {Prefer: 'return=representation'}, body: JSON.stringify({status: 'reviewed'})
        });
        if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Request changed');
      } else {
        const rows = read(storageKey, []).map(item => item.id === row.id ? {...item, status: 'reviewed'} : item);
        if (!save(storageKey, rows)) throw new Error('Storage unavailable');
      }
      await refresh();
    } catch {
      status.textContent = 'Could not mark this request reviewed. Refresh the inbox and try again.';
      button.disabled = false;
    }
  }

  function renderRequest(row) {
    const card = document.createElement('article');
    card.className = 'request-card';
    const name = document.createElement('h3');
    name.textContent = row.name;
    const context = document.createElement('p');
    context.className = 'muted';
    context.textContent = [row.building, row.floor, row.status === 'pending' ? 'Pending' : 'Reviewed'].filter(Boolean).join(' · ');
    card.append(name, context);
    if (row.details) {
      const details = document.createElement('p');
      details.textContent = row.details;
      card.append(details);
    }
    const pinPreview = showSuggestionPin(row, getGraph);
    if (pinPreview) card.append(pinPreview);
    if (row.published_location_id) {
      const published = document.createElement('p');
      published.textContent = 'Added to campus map';
      card.append(published);
    } else if (onPublish) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text-button';
      button.textContent = 'Add to map';
      button.onclick = () => onPublish(row);
      card.append(button);
    }
    if (row.status === 'pending' && !row.published_location_id) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text-button';
      button.textContent = 'Mark reviewed';
      button.onclick = () => markReviewed(row, button);
      card.append(button);
    }
    return card;
  }

  async function refresh() {
    const button = $('requests-refresh');
    if (button.disabled) return;
    button.disabled = true;
    list.replaceChildren();
    status.textContent = 'Loading requests…';
    try {
      await account.requireAdmin();
      const demoPublished = cloud ? {} : read('vjti-demo-published-locations', {});
      const rows = cloud
        ? await api(`${table}?order=status.asc,created_at.desc,id.desc`)
        : read(storageKey, []).map(row => demoPublished[row.id]
          ? {...row, status: 'reviewed', published_location_id: demoPublished[row.id].location.id} : row);
      if (!requestsDialog.open || !account.state().admin) return;
      list.replaceChildren(...rows.map(renderRequest));
      const pending = rows.filter(row => row.status === 'pending').length;
      status.textContent = rows.length ? `${pending} pending · ${rows.length - pending} reviewed` : 'No missing-location requests yet.';
    } catch {
      status.textContent = 'Could not load location requests. Check your admin session and try again.';
    } finally {
      button.disabled = false;
    }
  }

  $('requests-open').onclick = () => {
    if (!account.state().admin) return;
    requestsDialog.showModal();
    void refresh();
  };
  $('requests-refresh').onclick = refresh;
  $('requests-close').onclick = () => requestsDialog.close();
  requestsDialog.addEventListener('close', () => list.replaceChildren());
}
