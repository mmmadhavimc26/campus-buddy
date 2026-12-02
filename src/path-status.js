export function mountPathStatus({account, api, cloud, read, save, getGraph, onSaved}) {
  const $ = id => document.getElementById(id);
  const dialog = $('path-status-dialog');
  const picker = $('path-status-edge');
  const status = $('path-status-result');

  function selectedEdge() { return getGraph().paths[Number(picker.value)]; }
  function fill() {
    const edge = selectedEdge();
    $('path-closed').checked = edge?.is_closed === true;
    $('path-step-free').value = edge?.step_free == null ? 'unknown' : String(edge.step_free);
    status.textContent = '';
  }
  picker.onchange = fill;
  $('path-status-open').onclick = () => {
    if (!account.state().admin) return;
    const {locations, paths} = getGraph();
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
    button.disabled = true;
    try {
      await account.requireAdmin();
      if (cloud) {
        const rows = await api(`paths?id=eq.${encodeURIComponent(edge.id)}`, {method: 'PATCH', headers: {Prefer: 'return=representation'}, body: JSON.stringify(patch)});
        if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Path unavailable');
      } else {
        const changes = read('vjti-demo-path-status', {});
        changes[`${edge.from}|${edge.to}`] = patch;
        if (!save('vjti-demo-path-status', changes)) throw new Error('Storage unavailable');
      }
      onSaved(edge, patch);
      status.textContent = cloud ? 'Path status updated.' : 'Path status saved in this browser.';
    } catch { status.textContent = 'Could not save the path status.'; }
    finally { button.disabled = false; }
  };
}
