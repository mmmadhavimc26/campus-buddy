// Isolate local demonstrations from credentials inherited from the shell.
for(const key of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','GOOGLE_MAPS_API_KEY'])delete process.env[key];
await import('./serve.mjs');
