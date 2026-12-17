import {once} from 'node:events';

// Keep the preview in the test runner so Windows can close it without a shell process tree.
export default async function startPreview() {
  if (process.env.CAMPUS_LIVE_TESTS === '1') {
    if (process.getBuiltinModule('fs').existsSync('.env')) process.loadEnvFile('.env');
  } else {
    for (const key of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','GOOGLE_MAPS_API_KEY']) delete process.env[key];
  }
  const {server}=await import('../scripts/serve.mjs');
  if (!server.listening) await once(server,'listening');
  return async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  };
}
