export function mountGateQr() {
  const $ = id => document.getElementById(id);
  const dialog = $('gate-qr-dialog');
  $('gate-qr-close').onclick = () => dialog.close();
  $('gate-qr-open').onclick = async () => {
    const url = new URL(window.location.href);
    url.search = '?from=gate';
    url.hash = '';
    $('gate-qr-link').href = url.href;
    $('gate-qr-local').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    $('gate-qr-image').replaceChildren();
    $('gate-qr-download').hidden = true;
    $('gate-qr-status').textContent = 'Generating QR code…';
    dialog.showModal();

    try {
      const {default: qrcode} = await import('../vendor/qrcode.mjs');
      const qr = qrcode(0, 'M');
      qr.addData(url.href);
      qr.make();
      const svg = qr.createSvgTag(6, 24);
      const image = document.createElement('img');
      image.alt = 'QR code for directions from Main Gate (North)';
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      $('gate-qr-image').replaceChildren(image);
      $('gate-qr-download').href = image.src;
      $('gate-qr-download').hidden = false;
      $('gate-qr-status').textContent = '';
    } catch {
      $('gate-qr-status').textContent = 'Could not generate the QR code. You can still open the directions link.';
    }
  };
}
