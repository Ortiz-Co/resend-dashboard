// Runs the site on this computer the way Vercel does, with a stand-in for Microsoft's sign-in.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';

export const TENANT = '11111111-1111-1111-1111-111111111111', CLIENT = 'test-client';
export async function start({ port = 4600, msPort = 4601 } = {}) {
  Object.assign(process.env, { ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: CLIENT, ENTRA_CLIENT_SECRET: 'test-secret', RESEND_API_KEY: process.env.RESEND_API_KEY || 're_test', ADMIN_EMAILS: 'test@example.com, Second@example.com', TEST_LOGIN_BASE: `http://localhost:${msPort}` });
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'k', alg: 'RS256' };
  const ms = { claims: {}, issuer: `http://localhost:${msPort}/${TENANT}/v2.0` }, codes = new Map();
  const fake = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.endsWith('/authorize')) { codes.set('c', u.searchParams.get('nonce')); res.writeHead(302, { Location: `${u.searchParams.get('redirect_uri')}?code=c&state=${ms.state || u.searchParams.get('state')}` }); return res.end(); }
    if (u.pathname.endsWith('/keys')) return res.end(JSON.stringify({ keys: [jwk] }));
    const id_token = await new SignJWT({ nonce: codes.get('c'), tid: TENANT, oid: 'person-1', name: 'Test Person', preferred_username: 'test@example.com', ...ms.claims }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(ms.issuer).setAudience(ms.audience || CLIENT).setIssuedAt().setExpirationTime('5m').sign(privateKey);
    res.end(JSON.stringify({ id_token }));
  }).listen(msPort);
  const { default: middleware, config } = await import('../middleware.js');
  const auth = (await import('../api/auth.js')).default, data = (await import('../api/data.js')).default;
  const guarded = new RegExp(`^${config.matcher}$`), types = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };
  const extra = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url))).headers[0].headers;
  const site = http.createServer(async (req, res) => {
    extra.forEach((h) => res.setHeader(h.key, h.value));
    const u = new URL(req.url, `http://${req.headers.host}`);
    if (guarded.test(u.pathname)) {
      const r = await middleware(new Request(u, { method: req.method, headers: req.headers }));
      if (r.headers.get('x-middleware-next') !== '1') { res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(await r.text()); }
    }
    if (u.pathname.startsWith('/api/auth/')) { req.url = `/api/auth?step=${u.pathname.slice(10)}&${u.searchParams}`; return auth(req, res); }
    if (u.pathname === '/api/data') return data(req, res);
    const file = u.pathname === '/' ? '/index.html' : u.pathname;
    try { const body = await readFile(new URL(`..${file}`, import.meta.url)); res.setHeader('Content-Type', types[file.split('.').pop()] || 'text/plain'); res.end(body); } catch { res.statusCode = 404; res.end('Not found'); }
  }).listen(port);
  return { base: `http://localhost:${port}`, ms, stop: () => { site.close(); fake.close(); site.closeAllConnections(); fake.closeAllConnections(); } };
}
if (process.argv[1]?.endsWith('server.mjs')) console.log((await start()).base);
