# Palm Readings AI

The whole palmreadings.ai site (marketing pages and the reading app) on Cloudflare Workers.

- **Astro** builds the pages in `src/pages/` to static HTML (home, about, contact, privacy, terms, 404).
- **The reading app** is React (`src/app/`), mounted at `/reading/`.
- **The Worker** (`worker/index.ts`) serves the site and handles `/api/reading`, `/api/feedback`,
  `/api/contact`, plus redirects: `app.palmreadings.ai` → `/reading/`, `www` → bare domain, old
  WordPress-only URLs → home. The WordPress URLs `/about/`, `/contact/`, `/privacy-policy/`, `/terms/`
  are kept as-is.
- **Server code** for readings lives in `server/`; types shared with the app are in `shared/`.

Design: "celestial modern" redesign (Nov 2026). Tokens (colors, palm line colors, radii, shadows) are in
`src/styles/global.css`; shared classes `.btn-gold`, `.btn-ghost`, `.panel`, `.panel-raised`, `.starfield`,
`.hero-glow`, `.accent` (italic gold Cormorant word in a heading) and `.eyebrow`. Fonts: Cinzel (headings),
Cormorant Garamond italic (accents), Outfit (everything else). Rules: nothing smaller than 14px (`text-xs` is
14px), no em dashes in copy, the same color for each palm line everywhere. Legal pages (Privacy Policy, Terms of Use,
Refund Policy) share `src/layouts/Legal.astro`, whose "On this page" list stays in view and highlights the current
section; everything else uses `src/layouts/Base.astro` (header and footer).

## How a reading works

1. **Choose** – Full Life, Love, Career, or Couples.
2. **About you** – dominant hand (required), optional name, age, pronouns, marriage & children
   predictions (on by default, can be unticked), and an optional "What are you most curious about?".
3. **Photos** – both palms are always required. The pinky-side photo of the dominant hand becomes
   required when marriage & children predictions are on (that's where those lines are). Photos are
   resized to ≤1600px JPEG in the browser before upload.
4. **Server pipeline** (`server/pipeline.ts`), streamed to the browser as progress events:
   - **Observe** – one vision call per person returns structured data on what is visible and flags
     unusable photos.
   - **Preview** – a text-only call writes the free part (headline, summary, life at a glance, what
     each hand shows, marriage and children numbers) from those observations plus the palmistry
     rulebook (`server/rulebook.ts`), in a fixed structure (`server/schemas.ts`).
   - **Full** – after payment (right away for readings paid up front, or later when a preview is
     unlocked), a second text-only call writes every section, the timeline, career paths, family
     explanations, reflection and mantra from the stored observations, consistent with the preview.
     Each section lists the features it is based on.
5. **Saved at a private link** – the reading (D1) and its photos (R2) are stored and the browser moves to `/r/<id>/` (a 128-bit random id, not indexed by search engines). Anyone with
   the link can view or delete it. No user accounts. Readings are kept until deleted; **photos are
   deleted 3 years after the link was last opened** by a daily cron job (`expireOldPhotos` in
   `server/store.ts`). An optional checkbox records permission to use the photos in marketing; it can
   be changed later on the private link.
6. **Results** (`src/app/components/Results.tsx`), phone-first, in this order:
   - headline and summary (one combined reading of both hands);
   - **Your life at a glance**: Marriage and Children as big numbers or small ranges ("1–2 Marriages",
     "1 Child") from the relationship and children lines, plus Career, Money, Biggest turning point
     and Life path. Each card shows how clearly its features could be seen ("Clearly visible", "Faint
     or partly visible", "Can't assess from this photo") and links to its section; a disclaimer says
     these are traditional interpretations, not guarantees. If the side photo was skipped, Marriage and
     Children say so instead of guessing. Couples readings show named traits instead;
   - **Explore your hands** (`HandExplorer.tsx`): Left/Right cards ("natural tendencies" /
     "developed path", framed as our method), the photo next to a drawn diagram (`HandDiagram.tsx`,
     generated from the observations, not traced), each line with its visibility, and a short note on
     what that hand shows on its own;
   - **Born With vs. Built**: how the two hands compare;
   - **Your life timeline**: 3–5 approximate periods from the palmistry timing scale ("Timing unclear"
     when the palm gives no age);
   - section cards: a short name, 2–3 tags (not all flattering), the lines it is read from, the text,
     **The other side** (a real challenge or trade-off), and what it is based on (faint features
     marked). Career & Success has "Paths that fit"; Marriage & Family shows the numbers with their
     explanations;
   - an optional, collapsed **Personal reflection** (the old "next two weeks"), and the mantra.

   If the person picked what they're **most curious about** during setup (marriage, children, career,
   money or life changes), that card and section come first and the AI goes deepest there.
   Navigation: a sticky left sidebar with section links on desktop; a bar at the bottom of the screen on
   phones. Each line has one color everywhere (`LINE_COLORS` in `observationText.ts`). The reading
   never shows scores, percentages, or health, lifespan or addiction claims (see `server/prompts.ts`).

## Saved readings, deletion requests and stats

Storage code: `server/store.ts`, schema: `migrations/`. Each row has anonymous columns (mode, focus,
age band, dominant hand, element, marriage/children ranges, feedback rating) for statistics, plus the
full reading JSON (which includes any first name given).

**Deleting a reading for someone who emails in.** On the admin page (`/admin/`, Readings tab), search by
their private link, first name or email, check it's theirs, and click Delete (this also deletes its
photos). From a script, the same works with the admin token:
`curl -X DELETE https://palmreadings.ai/api/admin/readings/<id> -H "Authorization: Bearer $ADMIN_TOKEN"`.

**Photos you may use in marketing** (permission given and photos not yet expired):

```bash
npx wrangler d1 execute palmreadings --remote --command \
  "SELECT id, marketing_consent_at FROM readings WHERE marketing_consent = 1 AND photos_deleted_at IS NULL"
npx wrangler r2 object get palmreadings-photos/readings/<id>/p0-right-palm.jpg --remote --file palm.jpg
```

Re-check consent before each new use; people can withdraw it.

**Marketing stats** (anonymous columns only, never `data`):

```bash
npx wrangler d1 execute palmreadings --remote --command \
  "SELECT marriages, COUNT(*) n FROM readings WHERE include_family = 1 GROUP BY marriages ORDER BY n DESC"
npx wrangler d1 execute palmreadings --remote --command \
  "SELECT age_band, element, COUNT(*) n FROM readings GROUP BY 1, 2 ORDER BY n DESC"
```

Sections per reading type: `shared/plan.ts` (each has a `free`/`premium` tier for the paid version).

## Model providers

`AI_PROVIDER` = `anthropic`, `openai`, `gemini`, or `mock` (canned output, no key, for UI work).
`OBSERVE_MODEL` / `INTERPRET_MODEL` pick the model per step; Anthropic defaults to `claude-opus-5-5`,
OpenAI and Gemini require them.

## Comparing AI providers

`npm run compare` runs real palm photos through Anthropic and OpenAI and writes a blind side-by-side
report to `compare-report/index.html`. Put keys in `.dev.vars` and photos in `test-photos/<person>/`
(`left.jpg`, `right.jpg`, optional `side.jpg` and `person.json`); details at the top of
`scripts/compare.ts`. Both folders are git-ignored so photos are never committed.

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # keys, AI_PROVIDER, contact delivery
npx wrangler d1 migrations apply palmreadings --local   # once: local database
npm run dev:full                 # builds and runs site + API on http://localhost:8787
```

`dev:full` and `preview` always run fully locally (local D1, R2 and Worker) with wrangler's keyboard
shortcuts turned off, so a stray key press can't switch to remote mode or open a Cloudflare tunnel.
Stop the server with Ctrl+C.

For hot reload: `npm run preview` (Worker on :8787) in one terminal, `npm run dev` (Astro on :4321,
proxies /api) in another.

## Admin page

`palmreadings.ai/admin/` (`src/app/admin/AdminApp.tsx`, data from `server/admin.ts` and
`server/api/admin.ts`). Everything is read from the D1 database; nothing is kept in Google.

- **Overview**: revenue and sales, readings, free previews, how many were unlocked, paid-up-front
  readings and new subscribers (last 24 hours, 7 days, 30 days, all time); reading types, what people
  are most curious about, age bands, hand elements, feedback.
- **Messages**: contact form messages, with "Mark as handled".
- **Subscribers**: everyone who gave their email, with consent time; CSV export (active only, or
  everyone) for campaigns, and a manual unsubscribe.
- **Purchases**: paid checkouts, linked to the reading and to Stripe.
- **Feedback**: ratings and comments, linked to the reading.
- **Readings**: search by link, first name or email; open or delete (deletion requests).

**Who can open it.** In production, Cloudflare Access (free for up to 50 people) asks for a Google
Workspace sign-in before anyone reaches `/admin/` or `/api/admin/`, and the Worker checks the Access
sign-in again on every admin request. Set up once in the Cloudflare dashboard: Zero Trust → Access →
Applications → Add an application → Self-hosted, with two public hostnames, `palmreadings.ai/admin`
and `palmreadings.ai/api/admin`, and a policy "Allow" for your email address (add the workers.dev
host too while testing). Then copy the team domain (e.g. `palmreadings.cloudflareaccess.com`) and the
application's Audience (AUD) tag into `npx wrangler secret put ACCESS_TEAM_DOMAIN` and
`npx wrangler secret put ACCESS_AUD`. Without both, the admin page refuses everyone in production
(it is always open on localhost). Scripts can use `Authorization: Bearer <ADMIN_TOKEN>` instead.

## Email through Google Workspace

Cloudflare can't send email to customers, so emails go out from your Workspace account through a small
Google Apps Script (`google-apps-script/Code.gs`). It only sends; it stores nothing. It sends:
each contact form message to hello@palmreadings.ai (Reply goes to the visitor; the message is also
saved on the admin page), and the private reading link (after a free reading to people who gave their
email, and after a purchase).

1. Signed in as hello@palmreadings.ai, go to script.google.com → **New project**, name it
   "Palm Readings AI email".
2. Replace the code in `Code.gs` with `google-apps-script/Code.gs` (on a Mac:
   `pbcopy < google-apps-script/Code.gs`) and save.
3. **Project Settings → Script properties → Add script property**: `SECRET` = a long random string
   (`openssl rand -hex 24`). Optional: `CONTACT_TO` (default hello@palmreadings.ai), `FROM_ALIAS` (a
   "Send mail as" alias if the script runs under another account).
4. **Deploy → New deployment → Web app**. Execute as: **Me**. Who has access: **Anyone** (the website
   calls it without a Google sign-in; the secret keeps everyone else out). Deploy, authorize (on "Google
   hasn't verified this app": Advanced → Go to … → Allow), and copy the web app URL.
5. Locally, put both in `.dev.vars`: `GOOGLE_SCRIPT_URL=...` and `GOOGLE_SCRIPT_SECRET=...`. In
   production: `npx wrangler secret put GOOGLE_SCRIPT_URL` and `npx wrangler secret put GOOGLE_SCRIPT_SECRET`.
6. After changing the script later: **Deploy → Manage deployments → edit → Version: New version** (the
   URL stays the same).

Google Workspace sends up to about 1,500 emails a day this way. Without these settings, nothing is
emailed (contact messages are still saved on the admin page).

## Launch checklist

Do these in order. Nothing changes for visitors until the nameservers move (step 7).

1. **Back up WordPress**: Tools → Export (done), plus a full EasyWP backup. Images are already self-hosted.
2. **Cloudflare account** (free plan) and `npx wrangler login` on your Mac.
3. **Storage**, once:
   ```bash
   npx wrangler d1 create palmreadings          # paste the database_id into wrangler.jsonc
   npx wrangler r2 bucket create palmreadings-photos
   npx wrangler d1 migrations apply palmreadings --remote
   ```
4. **Bot check**: Cloudflare dashboard → Turnstile → Add widget for `palmreadings.ai` (and the
   `*.workers.dev` host while testing), mode "Managed". Put both keys in the Worker's settings:
   `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (the page gets the site key from `/api/config`).
5. **Secrets** (`npx wrangler secret put NAME` for each), then `npm run deploy` and test everything on the
   `*.workers.dev` address (it is automatically kept out of search engines):
   - Apply the database migrations again whenever `migrations/` changes:
     `npx wrangler d1 migrations apply palmreadings --remote`.
   - `OPENAI_API_KEY` (and `ANTHROPIC_API_KEY` if you switch providers). `AI_PROVIDER` and the models are
     set in `wrangler.jsonc`.
   - `TURNSTILE_SECRET_KEY`, `RATE_LIMIT_SALT` (any long random string), `ADMIN_TOKEN` (for scripts).
   - `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` (see Admin page).
   - `GOOGLE_SCRIPT_URL`, `GOOGLE_SCRIPT_SECRET` (see above).
   - `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (next step).
   - Set a monthly spending limit in your OpenAI account.
6. **Stripe**: create an account (test mode first). Developers → API keys → copy the secret key into
   `STRIPE_SECRET_KEY`. Developers → Webhooks → Add endpoint `https://<your workers.dev host or
   palmreadings.ai>/api/stripe/webhook` with the events `checkout.session.completed` and
   `checkout.session.async_payment_succeeded`; copy its signing secret into `STRIPE_WEBHOOK_SECRET`. Test a
   purchase with card 4242 4242 4242 4242, then switch both keys to live mode (and add the live webhook)
   before launch. In Stripe's settings, turn on email receipts and set the statement descriptor.
7. **Move the domain**: add palmreadings.ai to Cloudflare, which copies the existing DNS records. Check every
   record against Namecheap's Advanced DNS, especially the **Google Workspace email records**: the MX
   records, the SPF TXT (`v=spf1 include:_spf.google.com ~all`), DKIM (`google._domainkey`), DMARC
   (`_dmarc`) and any Google site-verification TXT. Missing any of these breaks email. Then switch the
   nameservers at Namecheap to Cloudflare's two.
8. **Attach the domain**: once Cloudflare shows the domain as active, uncomment the `routes` block in
   `wrangler.jsonc` and `npm run deploy` again (attaches palmreadings.ai, www and app). In Cloudflare →
   SSL/TLS → Edge Certificates, turn on **Always Use HTTPS**.
9. **Check**: every page, a full reading, the contact form (a message arrives in hello@ and on the admin page),
   an email to and from hello@palmreadings.ai, and that www.palmreadings.ai and app.palmreadings.ai
   redirect. `https://palmreadings.ai/robots.txt` should show the sitemap line, not "Disallow: /".
10. **Search engines**: in Google Search Console (and Bing Webmaster Tools), submit
   `https://palmreadings.ai/sitemap.xml` and request indexing of the home page. Old WordPress sitemap,
   feed and archive URLs already redirect.
11. **Cancel EasyWP** once everything has worked for a few days.

## SEO

- Titles (under 60 characters) and descriptions are set per page; every public page gets a canonical
  URL, Open Graph/Twitter tags with `public/images/og-palm-readings-ai.jpg`, and JSON-LD (Organization
  with the legal name, WebSite, the page type, breadcrumbs, and the palm reading Service on the home and
  reading pages). All of it is in `src/seo.ts` and `src/layouts/Base.astro`.
- `/sitemap.xml` is generated from `PUBLIC_PAGES` in `src/seo.ts`: **add new public pages there** and bump
  `updated` when a page changes meaningfully. `public/robots.txt` points to it.
- Private reading links (`/r/...`) and the 404 page are `noindex`. Any host other than palmreadings.ai
  (such as `*.workers.dev`) sends `noindex` and a robots.txt that blocks everything.
- Fonts are self-hosted (`@fontsource/*` in `global.css`), so no requests go to Google Fonts.

## Analytics and cookie consent

Google Analytics runs with Consent Mode (`src/layouts/Base.astro`). Its advertising features are off for
everyone. Visitors from the EU/EEA, UK and Switzerland (`shared/consent.ts`) get no analytics cookies until
they accept: the Worker marks their pages with `data-consent="required"` using Cloudflare's country, which
shows the cookie banner. Browsers sending Global Privacy Control get no analytics cookies. The "Cookie
settings" link in the footer reopens the banner for anyone. To see the banner from anywhere (locally, on
workers.dev or on the live site), add `?consent_region=1` to a page address, e.g.
`https://palmreadings.ai/?consent_region=1`.
- Content ideas with real search volume (US, Semrush, Nov 2026): palm reading lines (12,100/month), palm
  lines meaning (2,400), read my palm (880), palm reading love line (880), palm reading marriage line (720,
  low difficulty), life line (590), fate line (590), heart line (390). Guides on each line would be the
  biggest organic opportunity after launch.

## Bot protection and rate limits

`server/protect.ts`. `/api/reading` and `/api/contact` require a Cloudflare Turnstile token (invisible
for most visitors) and are rate limited per visitor (by hashed IP) and, for readings, by an overall
daily cap that bounds AI spend:

| Limit | Default | Setting |
|---|---|---|
| Readings per visitor per hour | 5 | `READINGS_PER_HOUR_PER_IP` |
| Readings per visitor per day | 15 | `READINGS_PER_DAY_PER_IP` |
| Readings per day, everyone | 500 | `READINGS_PER_DAY_TOTAL` |
| Contact messages per visitor per hour | 5 | – |

Limits are skipped on localhost (set `ENFORCE_LIMITS_LOCALLY=true` to test them). Counters are purged
after two days by the daily cron.

**Turnstile setup:** Cloudflare dashboard → Turnstile → Add widget for `palmreadings.ai` (mode
"Managed"). Add both keys to the Worker (Settings → Variables and Secrets, type Secret, or
`wrangler secret put`): `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. No rebuild is needed: pages
read the site key from `/api/config`. Also set `RATE_LIMIT_SALT`. To try it locally, use Cloudflare's
test keys from `.dev.vars.example`.

## Payments and the free reading

- **Free reading** (solo only, one per person): only the preview is written: headline, summary,
  "Your life at a glance" (each answer with a one-sentence summary), and "Explore your hands" (a note
  on each hand and one sentence per visible line). The rest of the reading is written only after
  payment, so a free preview holds nothing locked away. Free readings get the bot check, the per-visitor
  rate limits and the daily cap.
- **One per person**: recognized by email if given, else a long-lived cookie (`pr_vid`), with the IP
  address as a backstop (`FREE_READINGS_PER_IP`, default 3 a year). All stored hashed in `free_claims`
  and deleted after a year. Skipped on localhost unless `ENFORCE_LIMITS_LOCALLY=true`.
- **Unlock** ($4.99): the unlock card on a preview starts a Stripe Checkout; on return
  (`/r/<id>/?checkout=...`) the payment is confirmed with Stripe and the paid part is written from the
  stored observations (`POST /api/readings/:id/unlock`). The Stripe webhook also records payments, so a
  buyer who closes the tab still gets the full reading next time they open the link. A refresh mid-way
  waits for the write in progress instead of starting a second one.
- **Paid up front**: couples readings ($7.99) always, and solo readings once the free one is used. The
  paywall comes right after choosing the reading type; after checkout the visitor adds details and
  photos, and the whole reading is written with no bot check or limits. Each payment makes one reading.
- **Email**: before a free reading, an email box is the main path ("Email me my reading"), with a quieter
  "Continue without email". Entering an email means agreeing to marketing emails; the wording
  (`EMAIL_CONSENT_TEXT` in `shared/business.ts`) and time are stored in `subscribers`. Emails go out
  through the Google Apps Script with an unsubscribe link (`/api/unsubscribe`) and the postal address.
  The admin page's Subscribers tab exports the list as CSV for campaigns. Buyers get their link at the
  email used at checkout (transactional).
- **Prices**: `PRICE_SOLO_CENTS` / `PRICE_COUPLE_CENTS` (defaults 499 / 799). Promotion codes created in
  Stripe work at checkout.
- **Testing locally**: without `STRIPE_SECRET_KEY`, checkout is simulated on localhost (the paywall says
  "Test mode"), so the whole flow can be tried with the mock AI. Add `ENFORCE_LIMITS_LOCALLY=true` to
  `.dev.vars` to see the paywall after one free reading.

## Before launch

- **Legal review** of the Privacy Policy, Terms of Use and Refund Policy (drafts written Nov 2026 to
  match how the site handles data, payments and refunds).
