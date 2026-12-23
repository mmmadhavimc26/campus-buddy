export function mountPathStatus({account, api, cloud, read, save, getGraph, onSaved}) {
  const $ = id => document.getElementById(id);
  const dialog = $('path-status-dialog');
  const picker = $('path-status-edge');
  const status = $('path-status-result');
  const metres = $('path-team-metres');

  let choices=[];
  function selectedEdge() { return choices[Number(picker.value)]; }
  function fill() {
    const edge = selectedEdge();
    $('path-closed').checked = edge?.is_closed === true;
    $('path-step-free').value = edge?.step_free == null ? 'unknown' : String(edge.step_free);
    metres.value = edge?.measured_by_team ? String(edge.distance) : '';
    status.textContent = '';
  }
  picker.onchange = fill;
  $('path-status-open').onclick = () => {
    if (!account.state().admin) return;
    const {locations, paths} = getGraph();
    choices=paths.slice();
    const lookup = new Map(locations.map(place => [place.id, place.kind === 'junction' ? `${place.name} (${place.id})` : place.name]));
    picker.replaceChildren(...paths.map((edge, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = `${lookup.get(edge.from)} ↔ ${lookup.get(edge.to)}`;
      return option;
    }));
    fill();
    dialog.showModal();
  };
  $('path-status-close').onclick = () => dialog.close();
  $('path-status-form').onsubmit = async event => {
    event.preventDefault();
    const edge = selectedEdge(), button = $('path-status-save');
    if (!edge || button.disabled) return;
    const value = $('path-step-free').value;
    const patch = {is_closed: $('path-closed').checked, step_free: value === 'unknown' ? null : value === 'true'};
    const measurement = metres.valueAsNumber;
    if (Number.isFinite(measurement) && (!edge.measured_by_team || measurement !== edge.distance)) {
      Object.assign(patch, {distance: measurement, distance_verified: true, measured_by_team: true});
    }
    button.disabled = true;
    metres.disabled = true;
    picker.disabled = true;
    try {
      await account.requireAdmin();
      if (cloud) {
        if (edge.id == null || typeof edge.is_closed !== 'boolean' || edge.step_free === undefined) throw new Error('Missing walkway data');
        const access = edge.step_free === null ? 'is.null' : 'eq.' + edge.step_free;
        let filter = 'paths?id=eq.' + encodeURIComponent(edge.id) + '&is_closed=eq.' + edge.is_closed + '&step_free=' + access;
        if (patch.measured_by_team) {
          filter += '&distance=eq.' + edge.distance + '&distance_verified=eq.' + (edge.distance_verified === true);
        }
        const rows = await api(filter, {method: 'PATCH', headers: {Prefer: 'return=representation'}, body: JSON.stringify(patch)});
        if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Path unavailable');
      } else {
        const changes = read('vjti-demo-path-status', {});
        const key = `${edge.from}|${edge.to}`;
        changes[key] = {...changes[key],...patch};
        if (!save('vjti-demo-path-status', changes)) throw new Error('Storage unavailable');
      }
      choices[choices.indexOf(edge)]={...edge,...patch};
      onSaved(edge, patch);
      status.textContent = cloud ? 'Walkway updated.' : 'Path status saved in this browser.';
    } catch {
      status.textContent = patch.measured_by_team
        ? 'Could not save the measurement. Check the measured-paths migration and reopen the walkway to load its latest values.'
        : 'Walkway changed or unavailable. Reopen Manage locations to load current access and retry.';
    }
    finally { button.disabled = false; picker.disabled = false; metres.disabled = false; }
  };
}
