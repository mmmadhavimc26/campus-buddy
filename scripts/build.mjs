import {cp,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const url=(process.env.SUPABASE_URL??'').trim(),key=(process.env.SUPABASE_PUBLISHABLE_KEY??'').trim();
const googleMapsBrowserKey=(process.env.GOOGLE_MAPS_API_KEY??'').trim();
if(Boolean(url)!==Boolean(key))throw new Error('Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or leave both empty for demo mode.');
if (url) {
  let project;
  try { project = new URL(url); } catch { throw new Error('Invalid Supabase project URL.'); }
  if (project.protocol !== 'https:' || project.username || project.password ||
      project.pathname !== '/' || project.search || project.hash || /[?#]/.test(url)) {
    throw new Error('Use the HTTPS Supabase project origin without credentials, path, query or fragment.');
  }
}
if(key){
  if(key.startsWith('sb_secret_'))throw new Error('Secret keys must never be shipped to the browser. Use a publishable key.');
  if(!key.startsWith('sb_publishable_')){
    let role;try{role=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString()).role;}catch{}
    if(role!=='anon')throw new Error('Use a Supabase publishable key or legacy anon key, never a service_role key.');
  }
}
await mkdir('dist',{recursive:true});
for(const file of ['index.html','styles.css','src','assets','reference-data'])await cp(file,`dist/${file}`,{recursive:true});
await mkdir('dist/vendor',{recursive:true});
await cp(fileURLToPath(import.meta.resolve('qrcode-generator')), 'dist/vendor/qrcode.mjs');
await writeFile('dist/config.js',`window.CAMPUS_CONFIG = ${JSON.stringify({supabaseUrl:url ? new URL(url).origin : '',supabaseKey:key,googleMapsBrowserKey}).replace(/</g,'\\u003c')};\n`);
console.log(`Built dist/ (${url?'Supabase configured':'local demo mode'}).`);
