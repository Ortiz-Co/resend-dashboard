// The dashboard's numbers, for people who are signed in.
import { missingSettings, person } from '../lib/session.js';
import { numbers } from '../lib/resend.js';

function send(res, status, body) {
  res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
export default async function handler(req, res) {
  if (missingSettings().length) return send(res, 503, { code: 'not_configured' });
  const who = await person(req.headers.cookie);
  if (!who) return send(res, 401, { code: 'signed_out' });
  if (req.method !== 'GET') return send(res, 405, { code: 'bad_request' });
  try { return send(res, 200, { person: who.name || who.email, ...await numbers() }); } catch (e) { console.error(e.message); return send(res, 502, { code: 'unavailable' }); }
}
