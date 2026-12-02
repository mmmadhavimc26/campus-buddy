export function mountSignup({account}) {
  const $ = id => document.getElementById(id);
  const dialog = $('signup-dialog');
  const status = $('signup-result');
  let pending = false;

  $('signup-open').onclick = () => {
    if (!account.state().configured) return;
    $('signup-email').value = $('login-email').value;
    $('signup-password').value = '';
    $('signup-confirm').value = '';
    if (!pending) status.textContent = '';
    $('login-dialog').close();
    dialog.showModal();
  };
  $('signup-close').onclick = () => dialog.close();
  $('signup-back').onclick = () => {
    $('login-email').value = $('signup-email').value;
    dialog.close();
    $('login-open').onclick();
  };
  dialog.addEventListener('close', () => {
    $('signup-password').value = '';
    $('signup-confirm').value = '';
  });
  $('signup-form').onsubmit = async event => {
    event.preventDefault();
    if (pending) return;
    const email = $('signup-email').value.trim();
    const password = $('signup-password').value;
    if (password !== $('signup-confirm').value) {
      status.textContent = 'The passwords do not match.';
      $('signup-confirm').focus();
      return;
    }
    if (password.length < 8) { status.textContent = 'Use a password with at least 8 characters.'; return; }
    pending = true;
    $('signup-submit').disabled = true;
    status.textContent = 'Creating your account…';
    try {
      const redirect = new URL(window.location.pathname, window.location.origin);
      redirect.searchParams.set('account', 'confirm');
      const result = await account.signUp(email, password, redirect.href);
      $('signup-password').value = '';
      $('signup-confirm').value = '';
      status.textContent = result.confirmationRequired
        ? 'Check your email for a confirmation link. If you already have an account, return to sign in.'
        : 'Account created. Return to sign in with your email and password.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      pending = false;
      $('signup-submit').disabled = false;
    }
  };

  // Supabase verifies the email before redirecting. Discard callback tokens and
  // require password sign-in; the URL never grants account or administrator access.
  if (window.location?.href) {
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (url.searchParams.get('account') === 'confirm' || fragment.get('type') === 'signup') {
      const failed = fragment.has('error') || url.searchParams.has('error');
      url.hash = '';
      for (const key of ['account', 'error', 'error_code', 'error_description']) url.searchParams.delete(key);
      window.history.replaceState(null, '', url.pathname + url.search);
      $('login-open').onclick();
      $('login-result').textContent = failed
        ? 'This confirmation link has expired or could not be used. Try creating the account again to request a new link, or sign in if you already confirmed it.'
        : 'Email confirmation link opened. Sign in with your email and password to continue.';
    }
  }
}
