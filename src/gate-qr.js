export function mountGateQr({getGate}) {
  const $ = id => document.getElementById(id);
  const dialog = $('gate-qr-dialog');
  let revision=0;
  $('gate-qr-close').onclick = () => dialog.close();
  dialog.addEventListener('close',()=>{revision++;});
  $('gate-qr-open').onclick = () => open(true);
  $('site-qr-open').onclick = () => open(false);

  async function open(fromGate) {
    const request=++revision;
    const gateName = getGate()?.name ?? 'the main gate';
    $('gate-qr-title').textContent = fromGate ? 'Main Gate QR code' : 'Website QR code';
    $('gate-qr-origin').textContent = fromGate
      ? 'Scan to open directions starting at '+gateName+'.'
      : 'Scan to open Campus Buddy.';
    $('gate-qr-link').textContent = fromGate ? 'Open directions link' : 'Open Campus Buddy';
    const url = new URL(window.location.href);
    url.search = fromGate ? '?from=gate' : '';
    url.hash = '';
    $('gate-qr-link').href = url.href;
    $('gate-qr-local').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    $('gate-qr-image').replaceChildren();
    $('gate-qr-download').hidden = true;
    $('gate-qr-download').download = fromGate ? 'campus-main-gate-qr.svg' : 'campus-buddy-website-qr.svg';
    $('gate-qr-status').textContent = 'Generating QR code…';
    dialog.showModal();

    try {
      const {default: qrcode} = await import('../vendor/qrcode.mjs');
      if (request!==revision||!dialog.open) return;
      const qr = qrcode(0, 'M');
      qr.addData(url.href);
      qr.make();
      const svg = qr.createSvgTag(6, 24);
      const image = document.createElement('img');
      image.alt = fromGate ? 'QR code for directions from '+gateName : 'QR code for the Campus Buddy website';
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      $('gate-qr-image').replaceChildren(image);
      $('gate-qr-download').href = image.src;
      $('gate-qr-download').hidden = false;
      $('gate-qr-status').textContent = '';
    } catch {
      if (request!==revision||!dialog.open) return;
      $('gate-qr-status').textContent = 'Could not generate the QR code. You can still open the link.';
    }
  }
}
