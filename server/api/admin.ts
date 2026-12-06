// /api/admin/*: data for the admin page at /admin/. Every route requires adminUser() (Cloudflare Access
// sign-in, the ADMIN_TOKEN, or localhost).
import { READING_ID_RE } from '../../shared/types';
import {
  adminUser,
  listFeedback,
  listMessages,
  listPurchases,
  listSubscribers,
  LOCATION_PERIODS,
  locations,
  PAGE,
  type LocationPeriod,
  searchReadings,
  setMessageHandled,
  setUnsubscribed,
  stats,
  toCsv,
} from '../admin';
import type { Env } from '../env';
import { deleteReading } from '../store';

const HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };

/** A page of rows: `more` says whether there is another page (queries fetch one extra row to know). */
const page = (rows: unknown[]) => Response.json({ rows: rows.slice(0, PAGE), more: rows.length > PAGE }, { headers: HEADERS });

export async function handleAdminApi(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/admin/')) return null;
  const user = await adminUser(env, request);
  if (!user) return Response.json({ error: 'Not signed in. Open the admin page through Cloudflare Access.' }, { status: 401, headers: HEADERS });

  const url = new URL(request.url);
  const route = path.slice('/api/admin/'.length).replace(/\/$/, '');
  const method = request.method;

  if (route === 'me' && method === 'GET') return Response.json({ user }, { headers: HEADERS });
  if (route === 'stats' && method === 'GET') return Response.json(await stats(env), { headers: HEADERS });
  if (route === 'locations' && method === 'GET') {
    const asked = url.searchParams.get('period') as LocationPeriod | null;
    const period = asked && LOCATION_PERIODS.includes(asked) ? asked : '30d';
    const rows = await locations(env, period);
    if (url.searchParams.get('format') === 'csv') {
      const csv = rows.map((r) => ({
        country: r.country ?? 'unknown',
        state: r.region ?? '',
        readings: r.readings,
        sales: r.sales,
        revenue_usd: (r.revenue / 100).toFixed(2),
      }));
      return new Response(toCsv(csv), {
        headers: {
          ...HEADERS,
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="palmreadings-locations-${period}-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }
    return Response.json({ period, rows }, { headers: HEADERS });
  }
  if (route === 'messages' && method === 'GET') return page(await listMessages(env, url));
  if (route === 'purchases' && method === 'GET') return page(await listPurchases(env, url));
  if (route === 'feedback' && method === 'GET') return page(await listFeedback(env, url));
  if (route === 'readings' && method === 'GET') return page(await searchReadings(env, url));

  if (route === 'subscribers' && method === 'GET') {
    if (url.searchParams.get('format') === 'csv') {
      const rows = (await listSubscribers(env, url, true)) as Record<string, unknown>[];
      const active = url.searchParams.get('active') === '1' ? rows.filter((r) => !r.unsubscribed_at) : rows;
      return new Response(toCsv(active), {
        headers: {
          ...HEADERS,
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="palmreadings-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }
    return page(await listSubscribers(env, url));
  }

  const msg = route.match(/^messages\/(\d+)$/);
  if (msg && method === 'PATCH') {
    const body = (await request.json().catch(() => null)) as { handled?: boolean } | null;
    if (typeof body?.handled !== 'boolean') return Response.json({ error: 'Invalid request' }, { status: 400, headers: HEADERS });
    await setMessageHandled(env, Number(msg[1]), body.handled);
    return new Response(null, { status: 204, headers: HEADERS });
  }

  const unsub = route.match(/^subscribers\/unsubscribe$/);
  if (unsub && method === 'POST') {
    const body = (await request.json().catch(() => null)) as { email?: string } | null;
    if (!body?.email) return Response.json({ error: 'Invalid request' }, { status: 400, headers: HEADERS });
    await setUnsubscribed(env, body.email);
    return new Response(null, { status: 204, headers: HEADERS });
  }

  const reading = route.match(/^readings\/([^/]+)$/);
  if (reading && method === 'DELETE') {
    if (!READING_ID_RE.test(reading[1])) return Response.json({ error: 'Invalid id' }, { status: 400, headers: HEADERS });
    return Response.json({ deleted: await deleteReading(env, reading[1]) }, { headers: HEADERS });
  }

  return Response.json({ error: 'Not found' }, { status: 404, headers: HEADERS });
}
