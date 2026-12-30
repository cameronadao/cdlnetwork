# CDB ecosystem — controlled rollout

## Preview scope
The ecosystem pages, bilingual route definitions, academy curriculum, licensing
comparison and partner interest page are prelaunch content. Existing shop,
checkout, order delivery, customer CRM and payment links remain unchanged.
The partnership CTA points to the existing general Fillout form; it is not an
affiliate enrolment form. The academy has no checkout and licensing has no
available offers.

## Technical pilot (not activated by the preview)
1. Use an isolated Supabase test project or branch. Review and apply
   `supabase/cdb-ecosystem.sql`; check grants and RLS. No production migration is
   applied by this branch. Existing orders are not modified.
2. Set `CDB_PARTNERS_MODE=test`, `CDB_PARTNER_WEBHOOK_SECRET` and the isolated
   Supabase server credentials in a non-production deploy context. Do not copy
   production credentials to test. No mode or invalid mode disables endpoints.
3. Create an approved test partner with a randomly generated opaque code, terms
   acceptance, and an enabled test-mode offer mapped to the corresponding
   Stripe test Payment Link ID and URL. Avoid customer data in references.
4. Configure a **separate** signed Stripe test webhook destination
   `/api/cdb-partner-webhook` for `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `charge.refunded` and
   `charge.dispute.created`. This does not replace the fulfillment webhook.
5. Link: `/api/cdb-partner-link?code=CODE&product=PRODUCT_ID&lang=fr`. The
   endpoint checks active partner, approved offer, mode and Stripe domain.
   Stripe copies the opaque reference into its Checkout Session. No cross-site
   cookie, stored click history or attribution to Etsy/Payhip is implemented.
6. Test paid/unpaid, duplicate payment events, self-referral, mixed modes,
   tax-inclusive price, late/refund/dispute events and omitted tax data.
   Test the existing checkout and download workflow separately.
7. Records are pending, not automatically payable. Before validation and
   payouts, reconcile each session with Stripe, including disputes, refunds,
   settlement, chargebacks, tax, fraud, seller eligibility and contract terms.
   A 30-day initial hold is a proposed pilot setting, not a legal limit.
   The proposed commission model uses the final monthly validated sales count
   (1–9=20%, 10–29=30%, 30+=40%) across that month's eligible net-of-tax sales.
   Compute once at monthly close, round each amount down to a cent and review
   before approval. Later adjustments require reconciliation; no automatic
   payout is implemented. No fee for joining and no recruitment commission.
8. Build and verify the authenticated partner dashboard, admin validation,
   payout/invoicing and retention workflows before accepting actual affiliates.
   Legal/privacy review, opt-in and agreements are gates for production.
9. Only enable live offers after completing the pilot and approving agreement
   and payout controls. Live mode is rejected outside production. Existing
   fulfillment remains independent. Do not take real payments in previews.

## Licensing release gate
No license is granted merely by buying an existing product. Maintain evidence
of authorship, source assets, redistribution terms and the complete text of
each license version. Screen any third-party / stock / template elements.
The license offer table prevents enabling without rights review. Entitlements
are groundwork only — do not seed, grant, sell or deliver before payment
verification, documented license acceptance, private asset mapping and
download authorization are tested. Start with personal-use and approved
commercial-use products, then curated PLR; RR/MRR only upon additional review.
Avoid selling access to a resale/recruitment opportunity.

## Academy production gate
Build original lessons, exercises, assessments, FR/EN editorial review and
accessible video captions. Use the existing learning resources for discovery.
Publish the academy curriculum now only after reviewing the preview; open
enrolment after the actual course, pricing, consumer terms, checkout and
secure access are implemented.

## Partner dashboard preview (29 December 2026)
The bilingual dashboard at `/fr/espace-affilie/` and `/en/partner-portal/` shows
fictional data by default. It intentionally is not indexed in the sitemap.
`CDB_PARTNERS_PORTAL_ENABLED=true` is a separate flag and must be enabled only
in the isolated pilot, with `CDB_PARTNERS_MODE=test` and
`SUPABASE_PARTNER_PUBLISHABLE_KEY` for the same isolated project. Configure the
Supabase **email OTP template** to display the six-digit token, and verify
rate limits, abuse protection, expiration and an appropriate SMTP sender before
any invite. Create and approve the auth user and partner separately: no public
signup. The API validates the JWT with Supabase Auth and queries exclusively
by the authenticated partner's database id. It reports actual stored approved
and paid amounts; the monthly tier is indicative until reconciliation. No
refresh token is returned or stored by the client. The UTC month filter and
mode filter isolate reporting. Test actual login, emails, cross-account
access and expired tokens before activation. Add an admin-only reconciliation
and payout workflow before real commissions are approved.

## Initial product pilot — verify each checkout and rights before enabling
Proposed first pilot prioritizes existing business guides with direct Stripe
checkout. These are candidates, not activated offers or rights grants.

| Product ID | Pilot purpose | Existing scope |
| --- | --- | --- |
| three-customers-first | Validate an idea | FR/EN, direct checkout |
| small-useful-finished | Build a product | FR/EN, direct checkout |
| worth-recommending | Ethical affiliation | FR/EN, direct checkout |
| write-to-the-people-who-said-yes | Newsletter | Verify locale-specific asset and price |
| a-friend-sent-me | Referrals | FR/EN, direct checkout |
| here-let-me-show-you | Content acquisition | FR/EN, direct checkout |
| one-more-leg-to-stand-on | Revenue diversification | FR/EN, direct checkout |
| the-first-revenue-stream | Email sales | English product; verify locale disclosure |

Before enabling, reconcile the product's exact test Stripe link/ID, language,
price, tax and secure delivery mapping. Keep current live payment links intact.
No external marketplace commissions in this pilot. For licensing, separately
review source files and every third-party asset in the Beauty Business Studio
and Beauty Instagram Kit templates; do not infer resale rights from their
catalogue descriptions or include a standalone stock asset in a PLR offer.

## No-cost local simulation — 30 December 2026
Cameron's chosen approach is local testing only. Do not configure production or
preview credentials, apply the schema to either existing Supabase project,
create a paid project, or enable real affiliate payments.

From the existing repository, make an isolated worktree without changing the
current working branch:

```sh
git fetch origin feature/cdb-ecosystem-prelaunch
git worktree add --detach ../CDB-Partners-Local origin/feature/cdb-ecosystem-prelaunch
cd ../CDB-Partners-Local
node scripts/cdb-partner-sandbox.mjs
```

Open `http://127.0.0.1:8787/sandbox/`. Use `partner@example.test` or
`second@example.test` and request the fictional OTP `123456`. The sandbox
serves the actual portal markup, stylesheet and JS; calls the actual Netlify
functions locally; and replaces all outbound fetches with strict in-memory
Supabase/Auth simulation. The checkout link redirects to a local simulated
payment form, not Stripe. Test-mode sale events are signed using a disposable
fixture secret. There are no real emails, purchases, customer records,
commissions, database writes or financial operations. The sandbox only binds
to loopback and blocks external origins; it is excluded from the build's
published directories. Restart or reset to clear data. Stop with Ctrl+C.

Automated HTTP tests:

```sh
node --test tests/cdb-ecosystem.test.mjs tests/cdb-partner-integration.test.mjs tests/cdb-partner-sandbox.test.mjs
```

Verified locally: 20/20 tests; complete local HTTP referral → simulated
checkout → signed webhook → mock DB → authenticated dashboard flow, rejected
sales, duplicate events, isolated accounts, commission tiers of 20/30/40%,
review after refund and mock payout reference preservation. A separate local
browser binary was unavailable in the execution environment; actual FR/EN
preview rendering and month filtering were verified previously. The HTTP
simulation does not emulate all PostgreSQL, GoTrue or Stripe behaviour.

### Optional actual SQL constraints check (not executed here)

If Docker is already available on the Mac and the official `postgres:17-alpine`
image exists locally, run:

```sh
bash scripts/cdb-partner-sql-local.sh
```

The script refuses a non-local Docker endpoint, starts a new disposable
PostgreSQL container with no network or mapped ports, copies only the schema
and test fixtures, and removes that specific container on exit. If the image
is absent, the script stops and shows the optional explicit pull command;
there is no automatic install or paid service. The test stubs the three
Supabase roles and `auth.users`, applies the schema twice and verifies RLS,
privileges, enrolment and uniqueness constraints, sale validation and payout
reference checks, and the licence rights-review gate. It cannot certify real
Supabase Auth, webhook delivery or Stripe settlement. No Docker was available
in this execution environment, so this SQL check remains UNRUN.

### Tests required before any real pilot
- Isolated database actual migration, constraints and access checks.
- Real Stripe test Payment Link and signed test webhook; check delivery remains independent.
- OTP delivery, throttling, expiry, email identity and session token revocation.
- Admin reconciliation/payout controls including historical refund adjustments.
- Legal and tax validation, and explicit activation decision.

## Local CDB Workspace console — full operational rehearsal

This standalone module is **not wired to the existing production Workspace**.
No external account or service is required. If no clone exists, clone the branch
into a dedicated folder (does not change another copy of your website):

```sh
cd "$HOME"
git clone --branch feature/cdb-ecosystem-prelaunch --single-branch https://github.com/cameronadao/cdlnetwork.git CDB-Partners-Local
cd CDB-Partners-Local
node scripts/cdb-partner-sandbox.mjs
```

If already cloned, stop the server with Ctrl+C, then run:

```sh
cd "$HOME/CDB-Partners-Local" && git pull --ff-only && node scripts/cdb-partner-sandbox.mjs
```

Open `http://127.0.0.1:8787/sandbox/admin/` (admin),
`/sandbox/apply/?lang=fr` or `?lang=en` (application),
`/fr/espace-affilie/` or `/en/partner-portal/` (affiliate), and `/sandbox/`
(event controls). Use only fabricated names and `*.test` addresses. All state
is in memory, intentionally lost after reset/restart. No secrets needed.

1. Apply using a new `.test` address; review and approve in the local admin.
2. Log into the partner portal using that address and OTP `123456`; enable a
   synthetic pilot offer, follow its test link and simulate a paid checkout.
3. Confirm referral and commission; try suspend/reactivate and check rejected
   links. Simulate a refund. Keep an existing payout reference in review.
4. Close a period only after month end plus 30 days. The local console can
   advance its review clock by 31 days; the raw event simulator has explicit
   bypass buttons only for regression tests. Review required rows block closing;
   rejected, unpaid, self purchases, duplicate events and mismatched mode do
   not earn commissions. A refund after payout requires manual accounting
   correction; no negative transfer or clawback is executed.
5. The dummy product `synthetic-owned-demo` supports five indicative license
   types. Enable each only after the synthetic proof and reviewer confirmation.
   Simulate exact payment, consent and unique order reference, verify the local
   entitlement then revoke it. Real catalogue assets are never distributed.
6. Inspect the simulated mail queue and audit journal. Reset when finished.

Test command: `node --test tests/*.test.mjs` (31 passing including 10 new
subtests, as of 30 Dec 2026). Local HTTP checks only, not a visual browser test.

### Production integration contract (intentionally not activated)

- Workspace: use existing authenticated admin authorization and verify on the
  server for every read/write; no public admin API; use auditable operations,
  database transactions/locking and CSRF protection. Replace the disposable
  in-memory state with a reviewed additive migration in a dedicated isolated
  database. Use admin role claims controlled by the backend, not by the user.
- Fillout: application free, FR/EN, contact + preferred promotion channel,
  consent to actual terms and privacy notice (separate optional marketing
  consent), no payment fields. On signed authenticated callback validate exact
  form identifier, timestamp, replay/idempotency and schema. Queue candidate
  for manual review; never automatically create a paid entitlement.
- Stripe: preserve existing fulfillment webhook. Use independently signed
  test events, explicit test-mode product/price mapping, tax-exclusive amounts,
  one sale per session, one adjustment per event and a closed-month ledger.
  Post-payout adjustments must create separately authorized journal entries;
  never overwrite a paid record. Authenticate admin, export ledger, reconcile
  Stripe payouts and pay only after explicit approval and relevant tax checks.
- Supabase: no tenant data leakage, RLS, service role only on backend, graceful
  session revocation, rate limiting, backup/restore test; run actual SQL tests.
- R2: private files, short-lived signed URLs after verified entitlement; no
  raw bucket public access. License version and rights evidence must correspond
  to each product and each component/asset. Refund/revoke stops new downloads;
  no promise that previously downloaded copies can be remotely removed.
- Kit: separate opt-in for newsletters. Transactional mail and account access
  through a configured sender. Audit event IDs in an outbox and retry with
  idempotency; unsubscribed contacts never receive marketing campaigns.
- HeyGen/Canva: prepare scripts/workbooks in Notion, then review and record
  videos on existing quota only after approval. Keep FR/EN language separate.
- No real launch until terms, consumer cancellation, VAT, privacy, affiliate
  disclosure, license evidence, isolated Stripe/Supabase/R2 and rollback tested.

## CDB Library / Workspace preview — expansion of the existing brand

The existing CDB logo, DM Sans / Manrope typography, site and business
activities are retained. The Library page uses 12 professional discovery
collections linked to the existing shop listings. The 30 Dec 2026 snapshot
contains 85 published catalogue entries; 48 are in curated professional
collections. This is **discovery**, not a PLR/rights library, an ownership
claim or a paid membership. Existing checkout and product prices are untouched.
The page is noindexed and excluded from the sitemap until launch review.
It is not a copy of any third-party library. Existing rights always prevail.

- Regenerate public discovery metadata after catalog updates using
  `node scripts/build-cdb-library.mjs` in the complete repo. New entries are
  unclassified until explicitly curated; no private data, license evidence,
  file URLs or checkout IDs belong in the public index.
- Existing Workspace has a preview-only **Écosystème** button behind the
  existing board, with read-only public catalogue counts and links. The button
  remains hidden on the production hostname. No existing CRM functions or
  auth flows have changed. The actual admin integration continues to require
  server authorization, an isolated database, transactions and reconciliation.
- Local dashboard at `/sandbox/workspace/` links discovery, rights register,
  Academy production progress, Partners admin and library access simulation.
- `/sandbox/rights/`: all 85 catalogue records remain pending, triage only;
  packs/collections are highlighted by name pattern for review, not accused of
  noncompliance. CSV export lists the 85 records. Only two synthetic assets
  may be reviewed in simulation; rights checks for a restricted third-party
  example refuse PLR and MRR. No real rights are activated. Audit real sources
  and each asset before adding an actual rights offer.
- `/sandbox/academy/`: 30 local progress tracks for 15 FR/EN modules, explicit
  sequential confirmation and reset. Actual lessons remain Notion drafts,
  not recorded or published. Labels are simulated, not actual completed QA.
- `/sandbox/library-membership/`: synthetic 30-day access grant, consent,
  unique fictional payment, token check and revocation. No actual recurring
  charge, price, Stripe subscription, downloadable catalogue or renewal.
- `node --test tests/*.test.mjs`: 40 passing checks including discovery index,
  gated Workspace, local rights CSV and third-party denial, course stages,
  membership grant/dedup/revoke/cross-origin/reset. Actual PostgreSQL, Stripe,
  R2 and the full repository Netlify build remain required before release.

For strategic planning, use the internal plan and backlog; no internal
business metrics, third-party file contents or real rights evidence belong in
GitHub. Backlog entries are not completed original assets; translations and
bundles must not inflate original-product counts. Test the
business case before committing to any paid or lifetime membership offer.
