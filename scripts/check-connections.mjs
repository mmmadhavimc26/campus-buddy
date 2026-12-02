const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/$/, '');
const key = (process.env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();
let failed = false;
if (!url || !key) {
  console.log('Supabase: add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to .env.');
  failed = true;
} else {
  for (const [name, path] of [
    ['Authentication', '/auth/v1/health'],
    ['Account settings', '/auth/v1/settings'],
    ['Campus locations', '/rest/v1/locations?select=id,layout_version&limit=1'],
    ['Walkway status columns', '/rest/v1/paths?select=id,is_closed,step_free&limit=1']
  ]) {
    try {
      const response = await fetch(url + path, {headers: {apikey: key}, signal: AbortSignal.timeout(10000)});
      const data = await response.json();
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.message || data.msg || 'request rejected'}`);
      if (Array.isArray(data) && !data.length) throw new Error('Table is empty. Run the setup SQL.');
      if (name === 'Campus locations' && data[0].layout_version !== 'vjti-signboard-2012-v1') throw new Error('Campus layout version does not match this app.');
      console.log(`${name}: OK`);
      if (name === 'Account settings') {
        if (typeof data.disable_signup === 'boolean') console.log(`Public registration: ${data.disable_signup ? 'disabled' : 'enabled'}`);
        if (typeof data.mailer_autoconfirm === 'boolean') console.log(`Email confirmation: ${data.mailer_autoconfirm ? 'disabled (accounts auto-confirm)' : 'required'}`);
        if (typeof data.external?.email === 'boolean') console.log(`Email/password provider: ${data.external.email ? 'enabled' : 'disabled'}`);
        if (typeof data.external?.google === 'boolean') console.log(`Google sign-in provider: ${data.external.google ? 'enabled' : 'disabled'}`);
      }
    } catch (error) {
      failed = true;
      const reason = error.cause?.code === 'ENOTFOUND'
        ? 'Project hostname does not resolve. Check the project status and URL in Supabase.'
        : error.cause?.code === 'EACCES'
          ? 'This environment blocked the network request. Retry with network access.'
          : error.message;
      console.log(`${name}: ${reason}`);
    }
  }
}
console.log(process.env.GOOGLE_MAPS_API_KEY?.trim()
  ? 'Google Maps: browser key configured. Check billing, API restrictions, and a real route in the browser.'
  : 'Google Maps: key missing. External directions link remains available.');
console.log('This read-only check does not verify admin login, suggestion policies, or writes. Test those in the browser after applying the SQL.');
if (failed) process.exitCode = 1;
