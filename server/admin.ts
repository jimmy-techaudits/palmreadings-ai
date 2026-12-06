// The admin page's data: who may see it (Cloudflare Access or ADMIN_TOKEN) and the queries behind it.
import type { Env } from './env';
import { isLocal } from './protect';

// ---------- Access check ----------

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}
let certCache: { domain: string; keys: Jwk[]; at: number } | null = null;

function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function accessKeys(domain: string): Promise<Jwk[]> {
  if (certCache && certCache.domain === domain && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  certCache = { domain, keys, at: Date.now() };
  return keys;
}

/** Verifies the Cloudflare Access token (RS256) sent with every request that passed Access. Returns the email, or null. */
async function verifyAccess(env: Env, request: Request, now = Date.now()): Promise<string | null> {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h))) as { kid?: string; alg?: string };
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p))) as { aud?: string | string[]; exp?: number; iss?: string; email?: string };
    if (header.alg !== 'RS256') return null;
    const jwk = (await accessKeys(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
      'verify',
    ]);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(sig), new TextEncoder().encode(`${h}.${p}`));
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!ok || !aud.includes(env.ACCESS_AUD) || !payload.exp || payload.exp * 1000 < now) return null;
    if (payload.iss && payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
    return payload.email ?? 'access';
  } catch (e) {
    console.error('Access token check failed:', e);
    return null;
  }
}

/**
 * Who is using the admin page, or null if not allowed. Allowed: a valid Cloudflare Access sign-in, the
 * ADMIN_TOKEN as a bearer token (for scripts), or anyone on localhost (local development).
 */
export async function adminUser(env: Env, request: Request): Promise<string | null> {
  if (env.ADMIN_TOKEN && request.headers.get('authorization') === `Bearer ${env.ADMIN_TOKEN}`) return 'token';
  const access = await verifyAccess(env, request);
  if (access) return access;
  if (isLocal(request)) return 'localhost';
  return null;
}

// ---------- Contact messages ----------

export async function saveContactMessage(env: Env, m: { name: string; email: string; subject: string; message: string }) {
  await env.DB.prepare('INSERT INTO contact_messages (created_at, name, email, subject, message) VALUES (?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), m.name, m.email, m.subject, m.message)
    .run();
}

// ---------- Queries for the admin page ----------

const PAGE = 50;
const offsetOf = (url: URL) => Math.max(0, Number(url.searchParams.get('offset')) || 0);

export async function stats(env: Env) {
  const now = Date.now();
  const since = (days: number) => new Date(now - days * 86_400_000).toISOString();
  const one = async <T>(sql: string, ...args: unknown[]) => (await env.DB.prepare(sql).bind(...args).first<T>())!;
  const periods = await Promise.all(
    [1, 7, 30, 36500].map(async (days) => {
      // Free = started as a free preview (not paid up front); unlocked = previews later paid for.
      const r = await one<{ readings: number; free: number; unlocked: number; paid_upfront: number }>(
        `SELECT COUNT(*) AS readings,
           COALESCE(SUM(CASE WHEN id NOT IN (SELECT reading_id FROM purchases WHERE kind = 'reading' AND reading_id IS NOT NULL) THEN 1 ELSE 0 END), 0) AS free,
           COALESCE(SUM(CASE WHEN id IN (SELECT reading_id FROM purchases WHERE kind = 'unlock' AND paid_at IS NOT NULL AND reading_id IS NOT NULL) THEN 1 ELSE 0 END), 0) AS unlocked,
           COALESCE(SUM(CASE WHEN id IN (SELECT reading_id FROM purchases WHERE kind = 'reading' AND reading_id IS NOT NULL) THEN 1 ELSE 0 END), 0) AS paid_upfront
         FROM readings WHERE created_at > ?`,
        since(days),
      );
      const rev = await one<{ revenue: number; sales: number }>(
        'SELECT COALESCE(SUM(amount_cents), 0) AS revenue, COUNT(*) AS sales FROM purchases WHERE paid_at IS NOT NULL AND paid_at > ?',
        since(days),
      );
      const subs = await one<{ n: number }>('SELECT COUNT(*) AS n FROM subscribers WHERE created_at > ? AND unsubscribed_at IS NULL', since(days));
      return { days, ...r, revenue: rev.revenue, sales: rev.sales, subscribers: subs.n };
    }),
  );
  const breakdown = async (column: string) =>
    (
      await env.DB.prepare(`SELECT COALESCE(${column}, 'not given') AS label, COUNT(*) AS n FROM readings GROUP BY 1 ORDER BY n DESC LIMIT 10`).all<{
        label: string;
        n: number;
      }>()
    ).results;
  const ratings = await one<{ up: number; down: number }>(
    'SELECT SUM(CASE WHEN rating = 1 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN rating = -1 THEN 1 ELSE 0 END) AS down FROM readings',
  );
  const unread = await one<{ n: number }>('SELECT COUNT(*) AS n FROM contact_messages WHERE handled_at IS NULL');
  return {
    periods,
    focus: await breakdown("mode || ' / ' || focus"),
    curious: await breakdown('curious'),
    ageBands: await breakdown('age_band'),
    elements: await breakdown('element'),
    ratings: { up: ratings.up ?? 0, down: ratings.down ?? 0 },
    unreadMessages: unread.n,
  };
}

export type LocationPeriod = '30d' | '90d' | 'this-year' | 'last-year' | 'all';
export const LOCATION_PERIODS: LocationPeriod[] = ['30d', '90d', 'this-year', 'last-year', 'all'];

/** Start (inclusive) and end (exclusive) of a period, as ISO strings. Calendar years are UTC. */
function periodBounds(period: LocationPeriod, now = new Date()): [string, string] {
  const year = now.getUTCFullYear();
  const end = '9999';
  if (period === '30d') return [new Date(now.getTime() - 30 * 86_400_000).toISOString(), end];
  if (period === '90d') return [new Date(now.getTime() - 90 * 86_400_000).toISOString(), end];
  if (period === 'this-year') return [`${year}-01-01`, end];
  if (period === 'last-year') return [`${year - 1}-01-01`, `${year}-01-01`];
  return ['', end];
}

export interface LocationRow {
  country: string | null;
  region: string | null;
  readings: number;
  sales: number;
  revenue: number;
}

/**
 * Readings (free and paid) and paid sales by country, and by state within the US. Location is where the
 * visitor was when the reading was made or the checkout started. Rows with no country predate tracking.
 */
export async function locations(env: Env, period: LocationPeriod): Promise<LocationRow[]> {
  const [from, to] = periodBounds(period);
  const [readings, sales] = await Promise.all([
    env.DB.prepare('SELECT country, region, COUNT(*) AS n FROM readings WHERE created_at >= ? AND created_at < ? GROUP BY country, region')
      .bind(from, to)
      .all<{ country: string | null; region: string | null; n: number }>(),
    env.DB.prepare(
      `SELECT country, region, COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents FROM purchases
       WHERE paid_at IS NOT NULL AND paid_at >= ? AND paid_at < ? GROUP BY country, region`,
    )
      .bind(from, to)
      .all<{ country: string | null; region: string | null; n: number; cents: number }>(),
  ]);
  const rows = new Map<string, LocationRow>();
  const row = (country: string | null, region: string | null) => {
    const key = `${country ?? ''}|${region ?? ''}`;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { country, region, readings: 0, sales: 0, revenue: 0 }));
    return r;
  };
  for (const r of readings.results) row(r.country, r.region).readings += r.n;
  for (const r of sales.results) {
    const out = row(r.country, r.region);
    out.sales += r.n;
    out.revenue += r.cents;
  }
  return [...rows.values()].sort((a, b) => b.revenue - a.revenue || b.readings - a.readings);
}

export async function listMessages(env: Env, url: URL) {
  return (
    await env.DB.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT ? OFFSET ?')
      .bind(PAGE + 1, offsetOf(url))
      .all()
  ).results;
}

export async function setMessageHandled(env: Env, id: number, handled: boolean) {
  await env.DB.prepare('UPDATE contact_messages SET handled_at = ? WHERE id = ?')
    .bind(handled ? new Date().toISOString() : null, id)
    .run();
}

export async function listSubscribers(env: Env, url: URL, all = false) {
  const sql = `SELECT email, created_at, consent_at, consent_text, source, first_reading_id, unsubscribed_at FROM subscribers ORDER BY created_at DESC`;
  return all
    ? (await env.DB.prepare(sql).all()).results
    : (
        await env.DB.prepare(`${sql} LIMIT ? OFFSET ?`)
          .bind(PAGE + 1, offsetOf(url))
          .all()
      ).results;
}

export async function setUnsubscribed(env: Env, email: string) {
  await env.DB.prepare('UPDATE subscribers SET unsubscribed_at = COALESCE(unsubscribed_at, ?) WHERE email = ?')
    .bind(new Date().toISOString(), email.toLowerCase())
    .run();
}

export async function listPurchases(env: Env, url: URL) {
  return (
    await env.DB.prepare(
      `SELECT session_id, created_at, kind, mode, focus, reading_id, amount_cents, email, paid_at, used_at FROM purchases
       WHERE paid_at IS NOT NULL ORDER BY paid_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(PAGE + 1, offsetOf(url))
      .all()
  ).results;
}

export async function listFeedback(env: Env, url: URL) {
  return (
    await env.DB.prepare(
      `SELECT id, rating, feedback, COALESCE(feedback_at, created_at) AS at, mode, focus FROM readings
       WHERE rating IS NOT NULL ORDER BY at DESC LIMIT ? OFFSET ?`,
    )
      .bind(PAGE + 1, offsetOf(url))
      .all()
  ).results;
}

/** Readings by private-link id, first name, or the email used for it (free reading or purchase). Newest first. */
export async function searchReadings(env: Env, url: URL) {
  const q = (url.searchParams.get('q') ?? '').trim();
  const select = `SELECT id, created_at, last_viewed_at, mode, focus, tier, paid_at, amount_cents, photos_deleted_at, marketing_consent,
      json_extract(data, '$.people[0].name') AS name FROM readings`;
  if (!q) {
    return (
      await env.DB.prepare(`${select} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
        .bind(PAGE + 1, offsetOf(url))
        .all()
    ).results;
  }
  const id = q.match(/\/r\/([A-Za-z0-9_-]{22})/)?.[1] ?? q;
  return (
    await env.DB.prepare(
      `${select} WHERE id = ?1
         OR lower(json_extract(data, '$.people[0].name')) = lower(?1)
         OR lower(json_extract(data, '$.people[1].name')) = lower(?1)
         OR id IN (SELECT first_reading_id FROM subscribers WHERE email = lower(?1))
         OR id IN (SELECT reading_id FROM purchases WHERE lower(email) = lower(?1))
       ORDER BY created_at DESC LIMIT 100`,
    )
      .bind(id)
      .all()
  ).results;
}

/** CSV with a header row; values are quoted and formula-like values are prefixed so spreadsheets don't run them. */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}

export { PAGE };
