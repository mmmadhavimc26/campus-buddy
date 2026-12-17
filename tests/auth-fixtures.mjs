// Mock Supabase tokens for local tests. Supabase verifies signatures in production.
export function testAccessToken(aal = 'aal2', method = 'totp') {
  const header = Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
  const payload = Buffer.from(JSON.stringify({aal,amr:[{method}]})).toString('base64url');
  return `${header}.${payload}.test-signature`;
}
