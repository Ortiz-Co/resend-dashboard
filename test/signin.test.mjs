import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './server.mjs';

let s; before(async () => { s = await start({ port: 4610, msPort: 4611 }); }); after(() => s.stop());
const at = (p, o = {}) => fetch(p.startsWith('http') ? p : s.base + p, { redirect: 'manual', ...o });
const jar = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
async function signIn(to = '/') {
  const a = await at(`/api/auth/login?return=${encodeURIComponent(to)}`), b = await at(a.headers.get('location'));
  return at(b.headers.get('location'), { headers: { cookie: jar(a) } });
}
test('nothing is served before sign-in', async () => {
  for (const p of ['/', '/index.html', '/dash.js', '/lib/resend.js', '/api/data', '/package.json']) {
    const r = await at(p); assert.equal(r.status, 401, p); assert.match(r.headers.get('x-robots-tag'), /noindex/);
  }
  const page = await at('/', { headers: { accept: 'text/html' } });
  assert.equal(page.status, 302); assert.match(page.headers.get('location'), /^\/api\/auth\/welcome/);
  assert.equal((await at('/favicon.png')).status, 200);
});
test('only people on the list get in', async () => {
  s.ms.claims = { oid: 'person-2', preferred_username: 'other@example.com', email: 'test@example.com' };
  const no = await signIn(); assert.equal(no.status, 403); assert.match(await no.text(), /You don’t have access/); assert.ok(!/rd_session=[^;]/.test(no.headers.getSetCookie().join('\n')));
  s.ms.claims = { oid: 'person-3', preferred_username: 'second@example.com' }; assert.equal((await signIn()).status, 302); s.ms.claims = {};
});
test('someone taken off the list loses access while signed in', async () => {
  const cookie = jar(await signIn()), list = process.env.ADMIN_EMAILS; assert.equal((await at('/', { headers: { cookie } })).status, 200);
  process.env.ADMIN_EMAILS = 'second@example.com';
  for (const p of ['/', '/api/data', '/dash.js']) assert.equal((await at(p, { headers: { cookie } })).status, 401, p);
  process.env.ADMIN_EMAILS = list;
});
test('a person on the list gets in', async () => {
  const r = await signIn(); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
  const page = await at('/', { headers: { cookie: jar(r) } });
  assert.equal(page.status, 200); assert.match(page.headers.get('x-robots-tag'), /noindex/);
});
test('sign-in never sends people to another site', async () => {
  for (const p of ['https://evil.example', '//evil.example', '/\\evil.example']) assert.equal((await signIn(p)).headers.get('location'), '/');
});
test('another organization, a wrong app, a reused nonce and a forged state are refused', async () => {
  for (const claims of [{ tid: 'other' }, { nonce: 'old' }, { oid: undefined }]) { s.ms.claims = claims; assert.equal((await signIn()).status, 403); }
  s.ms.claims = {}; s.ms.audience = 'other-app'; assert.equal((await signIn()).status, 500);
  delete s.ms.audience; s.ms.state = 'forged'; assert.equal((await signIn()).status, 400); delete s.ms.state;
});
test('a made-up session cookie is refused', async () => {
  assert.equal((await at('/api/data', { headers: { cookie: 'rd_session=a.b.c' } })).status, 401);
});
test('missing settings show the setup page, not the dashboard', async () => {
  const key = process.env.RESEND_API_KEY; delete process.env.RESEND_API_KEY;
  const r = await at('/', { headers: { accept: 'text/html' } }); process.env.RESEND_API_KEY = key;
  assert.equal(r.status, 503); assert.match(await r.text(), /RESEND_API_KEY/);
});
