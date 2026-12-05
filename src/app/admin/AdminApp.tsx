// The admin page at /admin/: stats, contact messages, subscribers, purchases, feedback and readings.
// Protected by Cloudflare Access in production; every request is checked again by the Worker.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, Download, ExternalLink, Loader2, Mail, RefreshCw, Search, Trash2 } from 'lucide-react';

type Row = Record<string, unknown>;
type Tab = 'overview' | 'messages' | 'subscribers' | 'purchases' | 'feedback' | 'readings';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'messages', label: 'Messages' },
  { id: 'subscribers', label: 'Subscribers' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'readings', label: 'Readings' },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  if (res.status === 401) throw new Error('You’re not signed in. Reload the page to sign in with Cloudflare Access.');
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `Error ${res.status}`);
  return res.status === 204 ? (undefined as T) : res.json();
}

const money = (cents: unknown) => (typeof cents === 'number' ? `$${(cents / 100).toFixed(2)}` : '');
const when = (iso: unknown) =>
  typeof iso === 'string' && iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

export default function AdminApp() {
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || 'overview');
  const [user, setUser] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ user: string }>('me')
      .then((r) => setUser(r.user))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    history.replaceState(null, '', `#${tab}`);
  }, [tab]);

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Palm Readings AI</p>
          <h1 className="mt-2 font-display text-4xl font-medium text-white">Admin</h1>
        </div>
        {user && <p className="text-sm text-ink-subtle">Signed in as {user === 'localhost' ? 'local development' : user}</p>}
      </div>

      {error ? (
        <p role="alert" className="mt-8 rounded-card-sm border border-[#f28ba8]/35 bg-[#f28ba8]/[0.08] p-5 text-ink">
          {error}
        </p>
      ) : !user ? (
        <Spinner />
      ) : (
        <>
          <nav aria-label="Admin sections" className="mt-8 flex flex-wrap gap-2 border-b border-lavender-300/12 pb-4">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`min-h-11 rounded-full px-5 text-base transition ${tab === t.id ? 'bg-gold-400 font-medium text-plum-900' : 'text-ink-soft hover:bg-white/5 hover:text-white'}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="mt-8">
            {tab === 'overview' && <Overview onOpen={setTab} />}
            {tab === 'messages' && <Messages />}
            {tab === 'subscribers' && <Subscribers />}
            {tab === 'purchases' && <Purchases />}
            {tab === 'feedback' && <Feedback />}
            {tab === 'readings' && <Readings />}
          </div>
        </>
      )}
    </div>
  );
}

function Spinner() {
  return (
    <p className="mt-10 flex items-center gap-2 text-ink-muted">
      <Loader2 className="animate-spin" size={20} /> Loading…
    </p>
  );
}

/** Loads a paged list; `more` loads the next page. */
function useList(path: string) {
  const [rows, setRows] = useState<Row[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(
    async (offset = 0) => {
      setLoading(true);
      setError('');
      try {
        const sep = path.includes('?') ? '&' : '?';
        const r = await api<{ rows: Row[]; more: boolean }>(`${path}${sep}offset=${offset}`);
        setRows((prev) => (offset ? [...prev, ...r.rows] : r.rows));
        setMore(r.more);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [path],
  );
  useEffect(() => {
    void load(0);
  }, [load]);
  return { rows, setRows, more, loading, error, reload: () => load(0), next: () => load(rows.length) };
}

function ListFooter({ list }: { list: ReturnType<typeof useList> }) {
  if (list.error) return <p className="mt-4 text-[#ffb3c1]">{list.error}</p>;
  if (list.loading) return <Spinner />;
  if (!list.rows.length) return <p className="mt-6 text-ink-muted">Nothing here yet.</p>;
  return list.more ? (
    <button onClick={list.next} className="btn-ghost mt-6 px-6 py-2.5 text-base">
      Load more
    </button>
  ) : null;
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-lavender-300/14">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-[rgba(20,16,44,0.8)] text-xs uppercase tracking-[0.08em] text-gold-400">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-lavender-300/10 text-ink-soft">{children}</tbody>
      </table>
    </div>
  );
}

const td = 'px-4 py-3 align-top';
const ReadingLink = ({ id }: { id: unknown }) =>
  typeof id === 'string' && id ? (
    <a href={`/r/${id}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-400 underline underline-offset-4">
      Open <ExternalLink size={14} />
    </a>
  ) : null;

// ---------- Overview ----------

interface Stats {
  periods: { days: number; readings: number; free: number; unlocked: number; paid_upfront: number; revenue: number; sales: number; subscribers: number }[];
  focus: { label: string; n: number }[];
  curious: { label: string; n: number }[];
  ageBands: { label: string; n: number }[];
  elements: { label: string; n: number }[];
  ratings: { up: number; down: number };
  unreadMessages: number;
}

function Overview({ onOpen }: { onOpen: (t: Tab) => void }) {
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Stats>('stats')
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <p className="text-[#ffb3c1]">{error}</p>;
  if (!data) return <Spinner />;
  const label = (d: number) => (d === 1 ? 'Last 24 hours' : d === 7 ? 'Last 7 days' : d === 30 ? 'Last 30 days' : 'All time');
  return (
    <div className="space-y-8">
      {data.unreadMessages > 0 && (
        <button onClick={() => onOpen('messages')} className="flex w-full items-center gap-3 rounded-card-sm border border-gold-400/40 bg-gold-400/[0.08] px-5 py-4 text-left text-ink">
          <Mail size={20} className="text-gold-400" /> {data.unreadMessages} contact message{data.unreadMessages === 1 ? '' : 's'} not yet marked as handled
        </button>
      )}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))]">
        {data.periods.map((p) => (
          <div key={p.days} className="panel p-5">
            <p className="eyebrow">{label(p.days)}</p>
            <p className="mt-2 font-display text-3xl text-white">{money(p.revenue)}</p>
            <p className="text-sm text-ink-subtle">{p.sales} sale{p.sales === 1 ? '' : 's'}</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <dt className="text-ink-subtle">Readings</dt>
              <dd className="text-right text-white">{p.readings}</dd>
              <dt className="text-ink-subtle">Free previews</dt>
              <dd className="text-right text-white">{p.free}</dd>
              <dt className="text-ink-subtle">Unlocked</dt>
              <dd className="text-right text-white">
                {p.unlocked}
                {p.free ? ` (${Math.round((100 * p.unlocked) / p.free)}%)` : ''}
              </dd>
              <dt className="text-ink-subtle">Paid up front</dt>
              <dd className="text-right text-white">{p.paid_upfront}</dd>
              <dt className="text-ink-subtle">New subscribers</dt>
              <dd className="text-right text-white">{p.subscribers}</dd>
            </dl>
          </div>
        ))}
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))]">
        <Breakdown title="Reading types" rows={data.focus} />
        <Breakdown title="Most curious about" rows={data.curious} />
        <Breakdown title="Age bands" rows={data.ageBands} />
        <Breakdown title="Hand elements" rows={data.elements} />
        <div className="panel p-5">
          <p className="eyebrow">Feedback</p>
          <p className="mt-3 text-white">
            {data.ratings.up} spot on · {data.ratings.down} off base
          </p>
        </div>
      </div>
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: { label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="panel p-5">
      <p className="eyebrow">{title}</p>
      <ul className="mt-3 space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex justify-between gap-2 text-ink-soft">
              <span>{r.label.replace(/_/g, ' ')}</span>
              <span className="text-white">{r.n}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-white/5">
              <div className="h-1.5 rounded-full bg-gold-400/70" style={{ width: `${(100 * r.n) / max}%` }} />
            </div>
          </li>
        ))}
        {!rows.length && <li className="text-ink-subtle">No readings yet.</li>}
      </ul>
    </div>
  );
}

// ---------- Messages ----------

function Messages() {
  const list = useList('messages');
  async function toggle(row: Row) {
    const handled = !row.handled_at;
    await api(`messages/${row.id}`, { method: 'PATCH', body: JSON.stringify({ handled }) });
    list.setRows((rows) => rows.map((r) => (r.id === row.id ? { ...r, handled_at: handled ? new Date().toISOString() : null } : r)));
  }
  return (
    <div className="space-y-4">
      {list.rows.map((m) => (
        <article key={String(m.id)} className={`panel p-5 ${m.handled_at ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-medium text-white">{String(m.subject)}</p>
              <p className="text-sm text-ink-subtle">
                {String(m.name)} ·{' '}
                <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`} className="text-gold-400 underline underline-offset-4">
                  {String(m.email)}
                </a>{' '}
                · {when(m.created_at)}
              </p>
            </div>
            <button onClick={() => void toggle(m)} className="btn-ghost px-4 py-2 text-sm">
              <Check size={16} /> {m.handled_at ? 'Mark as not handled' : 'Mark as handled'}
            </button>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-base text-ink-soft">{String(m.message)}</p>
        </article>
      ))}
      <ListFooter list={list} />
    </div>
  );
}

// ---------- Subscribers ----------

function Subscribers() {
  const list = useList('subscribers');
  async function unsubscribe(email: string) {
    if (!confirm(`Unsubscribe ${email}? They won’t get any more emails.`)) return;
    await api('subscribers/unsubscribe', { method: 'POST', body: JSON.stringify({ email }) });
    list.setRows((rows) => rows.map((r) => (r.email === email ? { ...r, unsubscribed_at: new Date().toISOString() } : r)));
  }
  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-3">
        <a href="/api/admin/subscribers?format=csv&active=1" className="btn-gold px-5 py-2.5 text-base">
          <Download size={18} /> Export active subscribers (CSV)
        </a>
        <a href="/api/admin/subscribers?format=csv" className="btn-ghost px-5 py-2.5 text-base">
          <Download size={18} /> Export everyone, incl. unsubscribed
        </a>
      </div>
      <p className="mb-5 text-sm text-ink-subtle">
        Before every campaign, export again so recent unsubscribes are left out. Each row keeps the consent wording and time as proof of consent.
      </p>
      <Table head={['Email', 'Signed up', 'Status', 'First reading', '']}>
        {list.rows.map((s) => (
          <tr key={String(s.email)}>
            <td className={`${td} text-white`}>{String(s.email)}</td>
            <td className={td}>{when(s.created_at)}</td>
            <td className={td}>{s.unsubscribed_at ? `Unsubscribed ${when(s.unsubscribed_at)}` : 'Subscribed'}</td>
            <td className={td}>
              <ReadingLink id={s.first_reading_id} />
            </td>
            <td className={`${td} text-right`}>
              {!s.unsubscribed_at && (
                <button onClick={() => void unsubscribe(String(s.email))} className="text-sm text-ink-subtle underline underline-offset-4 hover:text-white">
                  Unsubscribe
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <ListFooter list={list} />
    </div>
  );
}

// ---------- Purchases ----------

function Purchases() {
  const list = useList('purchases');
  return (
    <div>
      <Table head={['Paid', 'Amount', 'What', 'Email', 'Reading', 'Stripe']}>
        {list.rows.map((p) => (
          <tr key={String(p.session_id)}>
            <td className={td}>{when(p.paid_at)}</td>
            <td className={`${td} text-white`}>{money(p.amount_cents)}</td>
            <td className={td}>
              {p.kind === 'unlock' ? 'Unlocked a free reading' : p.mode === 'couple' ? 'Couples reading' : 'Paid reading'}
              {p.kind === 'reading' && !p.used_at ? ' (not started yet)' : ''}
            </td>
            <td className={td}>{String(p.email ?? '')}</td>
            <td className={td}>
              <ReadingLink id={p.reading_id} />
            </td>
            <td className={td}>
              {String(p.session_id).startsWith('cs_') && (
                <a
                  href={`https://dashboard.stripe.com/${String(p.session_id).startsWith('cs_test_') ? 'test/' : ''}checkout/sessions/${p.session_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-gold-400 underline underline-offset-4"
                >
                  View <ExternalLink size={14} />
                </a>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <ListFooter list={list} />
    </div>
  );
}

// ---------- Feedback ----------

function Feedback() {
  const list = useList('feedback');
  return (
    <div>
      <Table head={['When', 'Rating', 'Comment', 'Reading type', 'Reading']}>
        {list.rows.map((f) => (
          <tr key={String(f.id)}>
            <td className={td}>{when(f.at)}</td>
            <td className={`${td} text-white`}>{f.rating === 1 ? 'Spot on' : 'Off base'}</td>
            <td className={`${td} max-w-[420px] whitespace-pre-wrap`}>{String(f.feedback ?? '')}</td>
            <td className={td}>
              {String(f.mode)} / {String(f.focus)}
            </td>
            <td className={td}>
              <ReadingLink id={f.id} />
            </td>
          </tr>
        ))}
      </Table>
      <ListFooter list={list} />
    </div>
  );
}

// ---------- Readings ----------

function Readings() {
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const list = useList(q ? `readings?q=${encodeURIComponent(q)}` : 'readings');
  async function remove(id: string) {
    if (!confirm('Permanently delete this reading and its photos? This can’t be undone.')) return;
    await api(`readings/${id}`, { method: 'DELETE' });
    list.setRows((rows) => rows.filter((r) => r.id !== id));
  }
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQ(query.trim());
        }}
        className="mb-5 flex flex-wrap gap-3"
      >
        <label className="relative min-w-0 flex-[1_1_320px]">
          <span className="sr-only">Search readings</span>
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Private link, reading id, first name, or email"
            className="min-h-12 w-full rounded-input border border-lavender-300/20 bg-[rgba(6,6,15,0.6)] py-2.5 pl-11 pr-4 text-base text-white placeholder:text-ink-faint focus:border-gold-400"
          />
        </label>
        <button type="submit" className="btn-gold px-6 py-2.5 text-base">
          Search
        </button>
        {q && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setQ('');
            }}
            className="btn-ghost px-5 py-2.5 text-base"
          >
            <RefreshCw size={16} /> Show latest
          </button>
        )}
      </form>
      <p className="mb-5 text-sm text-ink-subtle">For a deletion request: search by the link, name or email they wrote from, check it’s theirs, then delete.</p>
      <Table head={['Created', 'Name', 'Type', 'Status', 'Last opened', '', '']}>
        {list.rows.map((r) => (
          <tr key={String(r.id)}>
            <td className={td}>{when(r.created_at)}</td>
            <td className={`${td} text-white`}>{String(r.name ?? '')}</td>
            <td className={td}>
              {String(r.mode)} / {String(r.focus)}
            </td>
            <td className={td}>
              {r.tier === 'preview' ? (r.paid_at ? 'Paid, writing' : 'Free preview') : r.amount_cents ? `Full (${money(r.amount_cents)})` : 'Full'}
              {r.photos_deleted_at ? ' · photos expired' : ''}
              {r.marketing_consent ? ' · photos OK for marketing' : ''}
            </td>
            <td className={td}>{when(r.last_viewed_at)}</td>
            <td className={td}>
              <ReadingLink id={r.id} />
            </td>
            <td className={`${td} text-right`}>
              <button onClick={() => void remove(String(r.id))} className="inline-flex items-center gap-1 text-sm text-[#f7a9bf] underline underline-offset-4">
                <Trash2 size={14} /> Delete
              </button>
            </td>
          </tr>
        ))}
      </Table>
      <ListFooter list={list} />
    </div>
  );
}
