export function mountAdminMfa({account, openAdmin, notify}) {
  const $ = id => document.getElementById(id);
  const dialog = $('admin-mfa-dialog');
  const form = $('admin-mfa-form');
  const code = $('admin-mfa-code');
  const status = $('admin-mfa-status');
  const submit = $('admin-mfa-submit');
  const factor = $('admin-mfa-factor');
  let opening = 0;

  function clear() {
    code.value = '';
    $('admin-mfa-key').textContent = '';
    $('admin-mfa-qr').replaceChildren();
    $('admin-mfa-setup').hidden = true;
    form.hidden = true;
    factor.replaceChildren();
  }

  $('admin-mfa-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { opening++; clear(); });

  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const attempt = opening;
    submit.disabled = true;
    status.textContent = 'Checking your code…';
    try {
      await account.verifyAdminMfa(factor.value,code.value.trim());
      if (attempt !== opening || !dialog.open) return;
      clear();
      dialog.close();
      await openAdmin();
    } catch (error) {
      if (attempt !== opening || !dialog.open) return;
      status.textContent = error.message;
      code.value = '';
      code.focus();
    } finally {
      if (attempt === opening) submit.disabled = false;
    }
  };

  return async function open() {
    if (dialog.open) return;
    if (!account.state().adminMfaRequired) return openAdmin();
    const attempt = ++opening;
    clear();
    submit.disabled = false;
    status.textContent = 'Loading your authenticator…';
    dialog.showModal();
    try {
      const result = await account.beginAdminMfa();
      if (attempt !== opening || !dialog.open) return;
      if (result.verified) {
        dialog.close();
        return openAdmin();
      }
      if (result.setup) {
        $('admin-mfa-setup').hidden = false;
        $('admin-mfa-key').textContent = result.setup.secret;
        try {
          const {default:qrcode} = await import('../vendor/qrcode.mjs');
          if (attempt !== opening || !dialog.open) return;
          const qr = qrcode(0,'M');
          qr.addData(result.setup.uri);
          qr.make();
          const image = document.createElement('img');
          image.alt = 'Scan to set up your administrator authenticator';
          image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.createSvgTag(4,16))}`;
          $('admin-mfa-qr').replaceChildren(image);
        } catch { /* The setup key remains available for manual entry. */ }
      }
      factor.replaceChildren(...result.factors.map(({id,label})=>{
        const option = document.createElement('option');
        option.value = id;
        option.textContent = label;
        return option;
      }));
      $('admin-mfa-factor-field').hidden = result.factors.length === 1;
      status.textContent = '';
      form.hidden = false;
      code.focus();
    } catch (error) {
      if (attempt !== opening || !dialog.open) return;
      status.textContent = error.message;
      notify('Close and reopen administrator tools to try again.');
    }
  };
}
