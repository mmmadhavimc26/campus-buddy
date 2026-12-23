import {renderCampusMap} from './campus-map.js';

const width = 1000;
const height = 760;
const svgNS = 'http://www.w3.org/2000/svg';

export function mapPoint(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > width || y < 0 || y > height) return null;
  return {map_x: Math.round(x), map_y: Math.round(y)};
}

function drawPin(map, point) {
  map.querySelector('.suggestion-pin')?.remove();
  if (!point) return;
  const pin = document.createElementNS(svgNS, 'path');
  pin.setAttribute('class', 'suggestion-pin');
  pin.setAttribute('d', 'M0 0 C-4 -8 -14 -16 -14 -25 A14 14 0 0 1 14 -25 C14 -16 4 -8 0 0 Z');
  pin.setAttribute('transform', `translate(${point.map_x},${point.map_y})`);
  map.append(pin);
}

export function createCampusPreview(getGraph) {
  const map = document.createElementNS(svgNS, 'svg');
  map.setAttribute('viewBox', `0 0 ${width} ${height}`);
  map.setAttribute('class', 'suggestion-map');
  const {locations,paths} = getGraph();
  map.innerHTML = renderCampusMap({locations,paths});
  map.querySelectorAll('[data-location]').forEach(node => {
    for (const attr of ['data-location', 'role', 'tabindex', 'aria-label', 'aria-pressed']) node.removeAttribute(attr);
    node.setAttribute('aria-hidden', 'true');
  });
  return map;
}

export function mountSuggestionPin({panel, container, hint, clear, getGraph}) {
  let point = null;
  let map;
  let resetView = () => {};
  function place(next,message='Pin placed. Tap again or use the arrow keys to move it.') {
    if (!next) return;
    point = next;
    if (map) drawPin(map, point);
    clear.disabled = false;
    hint.textContent = message;
  }
  panel.addEventListener('toggle', () => {
    if (!panel.open || container.firstChild) return;
    map = createCampusPreview(getGraph);
    map.classList.add('suggestion-map-picker');
    map.setAttribute('role', 'button');
    map.setAttribute('tabindex', '0');
    map.setAttribute('aria-label', 'Drop a pin on the campus map');
    map.setAttribute('aria-describedby', hint.id);
    let zoom = 1;
    let cx = width / 2;
    let cy = height / 2;
    const controls = document.createElement('div');
    controls.className = 'suggestion-map-controls';
    const zoomLabel = document.createElement('span');
    zoomLabel.setAttribute('aria-live', 'polite');
    function button(label, action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', action);
      controls.append(button);
      return button;
    }
    function updateView() {
      const w = width / zoom, h = height / zoom;
      cx = Math.max(w / 2, Math.min(width - w / 2, cx));
      cy = Math.max(h / 2, Math.min(height - h / 2, cy));
      map.setAttribute('viewBox', `${cx - w / 2} ${cy - h / 2} ${w} ${h}`);
      zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
      zoomIn.disabled = zoom >= 4;
      zoomOut.disabled = zoom <= 1;
    }
    const zoomIn = button('Zoom in', () => {
      if (point) { cx = point.map_x; cy = point.map_y; }
      zoom = Math.min(4, zoom * 2);
      updateView();
    });
    const zoomOut = button('Zoom out', () => { zoom = Math.max(1, zoom / 2); updateView(); });
    resetView = () => { zoom = 1; cx = width / 2; cy = height / 2; updateView(); };
    button('Reset view', resetView);
    controls.append(zoomLabel);
    updateView();
    let drag = null;
    let dragged = false;
    map.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      dragged = false;
      const matrix = map.getScreenCTM();
      if (!matrix || zoom === 1) return;
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, cx, cy, scale: matrix.a};
      map.setPointerCapture(event.pointerId);
    });
    map.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = true;
      cx = drag.cx - dx / drag.scale;
      cy = drag.cy - dy / drag.scale;
      updateView();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      map.addEventListener(type, () => { drag = null; });
    }

    map.addEventListener('click', event => {
      if (dragged) { dragged = false; return; }
      const matrix = map.getScreenCTM();
      if (!matrix) return;
      const {x, y} = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      place(mapPoint(x, y));
    });
    map.addEventListener('keydown', event => {
      const offsets = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
      const offset = offsets[event.key];
      if (!offset && event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      const x = point?.map_x ?? width / 2;
      const y = point?.map_y ?? height / 2;
      const step = event.shiftKey ? 1 : 12;
      if (offset) place(mapPoint(
        Math.max(0, Math.min(width, x + offset[0] * step)),
        Math.max(0, Math.min(height, y + offset[1] * step))
      ));
      else place(mapPoint(x, y));
    });
    container.append(controls, map);
    drawPin(map, point);
  });

  function reset() {
    point = null;
    if (map) drawPin(map, null);
    resetView();
    hint.textContent = 'Tap the map to place a pin. With the keyboard, press Enter to place it and use the arrow keys to move it.';
    clear.disabled = true;
  }
  clear.addEventListener('click', reset);
  return {value: () => point, reset, place};
}

export function showSuggestionPin(row, getGraph) {
  const point = mapPoint(row.map_x, row.map_y);
  if (!point) return null;
  const preview = document.createElement('details');
  preview.className = 'suggestion-pin-panel';
  const label = document.createElement('summary');
  label.textContent = 'View suggested pin';
  preview.append(label);
  preview.addEventListener('toggle', () => {
    if (!preview.open || preview.children.length > 1) return;
    const map = createCampusPreview(getGraph);
    map.setAttribute('role', 'img');
    map.setAttribute('aria-label', 'Campus map with the suggested location marked');
    drawPin(map, point);
    preview.append(map);
  });
  return preview;
}
