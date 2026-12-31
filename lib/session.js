// Sign-in sessions: a signed, http-only cookie. Works in middleware and in API functions.
import { SignJWT, jwtVerify } from 'jose';

export const COOKIE = 'rd_session';
export const FLOW = 'rd_flow';
const NEEDED = ['ENTRA_TENANT_ID', 'ENTRA_CLIENT_ID', 'ENTRA_CLIENT_SECRET', 'RESEND_API_KEY', 'ADMIN_EMAILS'];

export function missingSettings(env = process.env) {
  return NEEDED.filter((k) => !String(env[k] || '').trim());
}
async function key(use) {
  const secret = process.env.ENTRA_CLIENT_SECRET;
  if (!secret) throw new Error('not configured');
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`resend-dashboard:${use}:${secret}`)));
}
export async function sign(payload, use, ttl) {
  return new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(ttl).sign(await key(use));
}
export async function open(token, use) {
  if (!token) return null;
  try { return (await jwtVerify(token, await key(use), { algorithms: ['HS256'] })).payload; } catch { return null; }
}
export function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
export function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
/** Only the people listed in ADMIN_EMAILS may use the site. */
export function isAdmin(email) {
  const list = String(process.env.ADMIN_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return !!email && list.includes(String(email).toLowerCase());
}
/** The signed-in person, or null. The list is checked on every request, so someone taken off it loses access even while signed in. */
export async function person(cookieHeader) {
  const p = await open(readCookie(cookieHeader, COOKIE), 'session');
  return p && p.sub && isAdmin(p.email) ? { id: p.sub, name: p.name || '', email: p.email || '' } : null;
}
/** Only ever return to a page on this site. */
export function safeReturn(v) {
  const s = String(v || '/');
  return /^\/(?![\/\\])[^\s\\]*$/.test(s) && !s.startsWith('/api/') ? s : '/';
}
