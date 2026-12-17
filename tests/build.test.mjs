import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
test('build refuses server secrets and incomplete cloud configuration',()=>{
  for(const overrides of [
    ...['http://example.test','https://a:b@example.test','https://example.test/?key=x','https://example.test/#x','https://example.test/rest/v1/','invalid'].map(SUPABASE_URL=>({SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'})),
    {SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_secret_do-not-ship'},
    {SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:''},
    {SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:`a.${Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')}.b`}
  ]){
    const result=spawnSync(process.execPath,['scripts/build.mjs'],{env:{...process.env,...overrides},encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/Supabase|Secret keys|Set both/);
  }
});
