// Reads the dashboard's numbers from Resend. Only ever sends GET requests.
const API = 'https://api.resend.com/';
const ZONE = 'America/New_York';
const TRACKING_SINCE = Date.parse('2026-12-23T19:14:00Z'); // open and click tracking went live on events.ortizandco.com
const NOT_TRACKED = 'Not tracked';
const DAY = 864e5;

const time = (s) => Date.parse(String(s).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
const nyDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// Resend allows 10 requests a second for the whole team, so requests start at most 8 a second.
let slot = 0;
async function get(path, query = {}) {
  const q = new URLSearchParams(query).toString();
  for (let attempt = 0; ; attempt++) {
    const now = Date.now(); slot = Math.max(now, slot + 125); await pause(slot - now);
    const r = await fetch(API + path + (q ? `?${q}` : ''), { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`, 'User-Agent': 'resend-dashboard/1.0' }, signal: AbortSignal.timeout(20000) });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status >= 500) && attempt < 3) { await pause(1000 * (attempt + 1)); continue; }
    throw new Error(`Resend answered ${r.status} for ${path.split('/')[0]}`);
  }
}
async function pages(path, keepGoing = () => true) {
  const rows = []; let after;
  for (;;) {
    const d = await get(path, after ? { limit: 100, after } : { limit: 100 });
    rows.push(...d.data);
    if (!d.has_more || !d.data.length || !keepGoing(d.data.at(-1))) return rows;
    after = d.data.at(-1).id;
  }
}

async function read() {
  const now = Date.now(), from = now - 29 * DAY;
  const span = { start_date: nyDay(from), end_date: new Date(now).toISOString(), timezone: ZONE };
  const [allBroadcasts, segments, day, dayByBroadcast, byDomain, emails, domainList, contacts] = await Promise.all([
    pages('broadcasts'), pages('segments'),
    get('emails/metrics', { dimensions: 'period', ...span }), get('emails/metrics', { dimensions: 'period,broadcast', ...span }), get('emails/metrics', { dimensions: 'domain', ...span }),
    pages('emails', (last) => time(last.created_at) > now - 30 * DAY), pages('domains'), pages('contacts'),
  ]);
  const sentBroadcasts = allBroadcasts.filter((b) => b.sent_at);
  const audienceName = new Map(segments.map((s) => [s.id, s.name]));

  // Broadcasts are looked up by id, which reaches past Resend's 30-day limit
  const tracked = { delivered: 0, opened: 0, clicked: 0 };
  const broadcasts = await Promise.all(sentBroadcasts.map(async (b) => {
    const at = time(b.sent_at), on = at >= TRACKING_SINCE;
    const { totals: t } = await get('emails/metrics', { broadcast_id: b.id, start_date: isoDay(at - DAY), timezone: ZONE });
    if (on) { tracked.delivered += t.delivered; tracked.opened += t.unique_opened; tracked.clicked += t.unique_clicked; }
    return { at, id: b.id, name: b.name, audience: audienceName.get(b.segment_id) || 'Deleted audience', sent_on: nyDay(at), sent: t.sent, delivered: t.delivered, delivery_rate: t.delivery_rate, bounced: t.bounced, suppressed: t.suppressed, unsubscribed: t.unsubscribed, open_rate: on ? t.open_rate : NOT_TRACKED, click_rate: on ? t.click_rate : NOT_TRACKED };
  }));
  broadcasts.sort((a, b) => b.at - a.at);
  broadcasts.forEach((b) => delete b.at);

  const ids = new Set(sentBroadcasts.map((b) => b.id)), fromBroadcasts = {};
  for (const r of dayByBroadcast.data) if (ids.has(r.broadcast_id)) { const d = r.period.slice(0, 10); fromBroadcasts[d] = (fromBroadcasts[d] || 0) + r.sent; }
  const daily = day.data.map((r) => { const d = r.period.slice(0, 10), b = fromBroadcasts[d] || 0; return { day: d, sent: r.sent, from_broadcasts: b, other: r.sent - b, delivered: r.delivered, bounced: r.bounced }; });

  const bad = new Map();
  for (const e of emails) {
    if (!['bounced', 'delivery_delayed', 'failed', 'complained', 'suppressed'].includes(e.last_event) || time(e.created_at) < now - 30 * DAY) continue;
    const kind = { bounced: 'bounced', delivery_delayed: 'delayed' }[e.last_event] || 'other', on = nyDay(time(e.created_at));
    for (const address of e.to) {
      const p = bad.get(address) || { address, bounced: 0, delayed: 0, other: 0, latest_on: '', latest_email: '' };
      p[kind]++;
      if (on > p.latest_on) { p.latest_on = on; p.latest_email = e.subject; }
      bad.set(address, p);
    }
  }

  const audiences = await Promise.all(segments.map(async (s) => { const c = await pages(`segments/${s.id}/contacts`); return { audience: s.name, contacts: c.length, unsubscribed: c.filter((x) => x.unsubscribed).length }; }));

  const sentByDomain = new Map((byDomain.data || []).map((r) => [r.domain_id, r.sent]));
  const domains = await Promise.all(domainList.map(async (d) => {
    const records = (await get(`domains/${d.id}`)).records.filter((r) => !/tracking/i.test(r.record));
    return { domain: d.name, sending: records.length && records.every((r) => r.status === 'verified') ? 'Ready' : 'Needs attention', tracking: d.open_tracking && d.click_tracking ? 'On' : d.open_tracking || d.click_tracking ? 'Partly on' : 'Off', sent: sentByDomain.get(d.id) || 0 };
  }));

  const t = day.totals, rate = (n) => (tracked.delivered ? Math.round((1000 * n) / tracked.delivered) / 10 : 'No data yet');
  const summary = [{ first_day: daily[0]?.day, last_day: daily.at(-1)?.day, sent: t.sent, delivered: t.delivered, delivery_rate: t.delivery_rate, bounced: t.bounced, complained: t.complained, unsubscribed: t.unsubscribed, open_rate: rate(tracked.opened), click_rate: rate(tracked.clicked), contacts: contacts.length }];
  return { updated: new Date(now).toISOString(), summary, daily, broadcasts, problems: [...bad.values()], audiences, domains };
}

// One read serves everyone for 10 minutes. If a new read fails, the last good numbers stay up with their own time.
const FRESH = 10 * 60e3;
let last = null, reading = null;
export async function numbers() {
  if (last && Date.now() - Date.parse(last.updated) < FRESH) return last;
  reading ??= read().then((d) => (last = d)).finally(() => { reading = null; });
  try { return await reading; } catch (e) { if (last) { console.error(e.message); return last; } throw e; }
}
