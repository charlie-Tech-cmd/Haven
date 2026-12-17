# Haven Kitchen Concept

Haven is a responsive restaurant website and ordering concept for Haven Kitchen Concept, built around three connected experiences:

- **Discover Haven**: useful menu pages, business identity and mobile-friendly presentation.
- **Experience Haven**: Haven Moments for personalised food discovery.
- **Return to Haven**: a branded, order-ready experience that can grow into QR-powered reordering and rewards.

## Current milestone

This build includes:

- Responsive branded homepage
- Dedicated public routes for menu, food details, Haven Moments, brand story,
  mission, vision, values, contact, FAQ, order tracking, account, privacy,
  terms and delivery/pickup
- Optional promotions, gift meals, reservations and catering routes controlled
  by administrator settings
- An editable administration dashboard for mission, vision, core values,
  display order, menu categories, optional services, verified contact details,
  social links and customer policies
- A Contact Haven page with telephone, email, service area, address, opening
  hours, configured WhatsApp and social links, plus ordering, cancellation,
  delivery, refund, privacy and feedback policies
- A warm cream, deep green and earthy accent design system, food-led imagery,
  responsive layouts, readable cards and reduced-motion support
- A Haven roof-and-home lettermark with matching website, QR print-card,
  favicon, Apple touch and Android launcher assets
- An installable progressive web app with a public-page offline fallback;
  checkout, order submission, payment and customer APIs are never cached
- Published, server-priced delivery zones that owners can configure using
  verified service areas and Naira fees
- Haven Moments discovery cards
- Filterable restaurant menu
- Interactive order basket
- Server-validated checkout with delivery, pickup, scheduling, customizations,
  extras, discounts, fees and authoritative kobo totals
- QR menu, packaging, campaign, referral, loyalty and optional table QR
  management with stable redirects, SVG/PNG downloads and print cards
- Privacy-conscious QR analytics for raw scans, unique visitors, landing visits,
  menu views, add-to-cart events, completed orders and attributed sales
- Consent-aware Discover & Return journey connecting organic search, public
  food pages, ordering, packaging QR, rewards participation and recommendations
- Explicit customer consent controls for relevant recommendations and rewards;
  no unsolicited marketing messages are sent
- Server-readable public SEO pages, unique metadata, canonical URLs,
  structured data, sitemap, robots.txt and private-route noindex directives
- Scheduled gift orders with recipient delivery details, payment and private
  tracking links; shareable group orders with participant permissions,
  individual totals, organizer review and final checkout
- Consent-based Haven Rewards with completed-repeat-order issuance, configurable
  expiration and checkout redemption, plus a persisted issuance/redemption/
  expiration/adjustment ledger
- Validated order lifecycle for delivery and pickup, explicit failure,
  cancellation, rejection and refund states
- Live server order tracking with optional real rider tracking
- Configured email notifications for order status updates
- Guest-friendly menu search and filters for price, category, availability,
  dietary information and popularity
- Food detail pages with portions, ingredients, allergens, preparation estimates,
  extras, modifiers and suggested combinations
- Favorite meals and optional local customer preferences
- Seven editable Haven Moments, including Family Meal, Quick Lunch, Date Night,
  Celebration, Office Meal, Comfort Meal and Send Someone a Meal
- Menu management for categories, items, precise kobo prices, images,
  availability, portions, ingredients, allergens, preparation, extras,
  modifiers, bundles, featured meals and display order
- Business story and official brand footer
- Restaurant structured metadata

Administration drafts remain on the current device. Publishing Haven content
requires the owner access token and stores the approved content on the server
under `HAVEN_DATA_DIR`. Customer preferences remain on the current device. The
checkout API validates prices, availability, extras, modifiers, discounts and
fees on the server and ignores client-submitted totals.

Delivery zones are edited in the owner dashboard under **Delivery zones**.
Only active, verified areas appear at checkout; each zone's fee is recalculated
and validated on the server. Delivery checkout remains disabled until at least
one verified zone is active. The site does not assume a Nigerian city or
service area.

The PWA caches the public app shell and explicitly allowed, query-free public
pages only. API, admin, account, rewards, checkout, order-tracking and payment
routes are not cached. Customers need a connection to submit orders or pay; the
offline screen states that no order or payment was submitted. Private customer
data is not stored in the service-worker cache.

Brand raster assets in `public` are generated from the Haven lettermark by
`scripts/generate-brand-icons.ps1` on Windows with .NET `System.Drawing`.

Production use requires authenticated administration, a durable backend,
secure account handling, live order history, persistent order storage and
payment integration.

Published customer policies are hidden from public API and SEO output until an
owner explicitly marks all required policy sections current. The supplied
policy wording is a draft and should receive business and privacy/legal review
before publication. Contact details and social links are not prefilled with
invented business information.

Gift/group records, rewards consent profiles and the rewards ledger are stored
as local JSON files under `server/data` by default. Set `HAVEN_DATA_DIR` to use
a different private data directory. This file-backed store is intended for a
single server instance; production multi-instance deployments should use a
shared transactional database and secure backups.

## Deployment and recovery

The current customer application is the Vite/Express app. Build its frontend
and start the Express server with:

```bash
npm install
npm run build
npm start
```

The owner dashboard can upload menu images and videos through the authenticated
`/api/admin/media` endpoint. The default storage backend writes validated media
to `server/media` and serves it from `/media`. Set `HAVEN_MEDIA_DIR` to use a
private persistent volume. Image and video limits are controlled by
`HAVEN_MEDIA_IMAGE_MAX_BYTES` and `HAVEN_MEDIA_VIDEO_MAX_BYTES`.

For hosted, multi-instance deployments, set
`HAVEN_MEDIA_STORAGE_BACKEND=s3` and configure `HAVEN_S3_BUCKET`,
`HAVEN_S3_REGION`, `HAVEN_S3_PUBLIC_BASE_URL`, and the optional endpoint,
credential and path-style variables documented in `.env.example`. The upload
endpoint validates file signatures and MIME types before storing media.
Local disk storage is suitable for a single server instance only; use durable
S3-compatible object storage for production scaling and backups.

The server listens on port `3001` by default; set `PORT` for the deployment
platform. Keep credentials in the platform's secret store or a private
environment file, never in source control. Configure the public HTTPS origin,
payment callback and frontend URLs for the deployed domain. If running behind a
reverse proxy, set `HAVEN_TRUST_PROXY_HOPS` only to the exact number of trusted
proxy hops and terminate TLS at the proxy.

The Django deployment path and migration commands are documented below. Neither
deployment path currently provides a configured backup schedule or recovery
service. Before production, establish encrypted, access-restricted backups for
the PostgreSQL database, the private `HAVEN_DATA_DIR` files and any configured
object storage. Keep backups off the application host, define retention and
recovery targets, and regularly test restoration in an isolated environment.
Never include `.env` files or live credentials in data backups.

The current Express order records, payment/idempotency state, QR codes and QR
analytics are held in process memory; they cannot be recovered from a
`HAVEN_DATA_DIR` or database backup and are lost when the server restarts.
Move these records to durable transactional storage before using the current
app for real orders or printing persistent QR campaigns. The file-backed data
under `HAVEN_DATA_DIR` also needs its own backup and restore plan.

## Security and privacy controls

The Express API applies per-IP limits to `/api` (120 requests/minute), checkout
orders (20/minute) and `/qr` (60/minute). Adjust these with
`HAVEN_API_RATE_LIMIT_MAX`, `HAVEN_CHECKOUT_RATE_LIMIT_MAX` and
`HAVEN_QR_RATE_LIMIT_MAX`. The default proxy trust is disabled. Set
`HAVEN_TRUST_PROXY_HOPS` only to the exact number of trusted reverse-proxy hops;
do not trust client-supplied forwarding headers. Rate-limit counters use
process-local storage and are not shared across instances.

Guest order and payment status require both the order reference and a private
tracking code returned after checkout. The frontend keeps the code in the
current browser session; customers must keep it private. Checkout and refunds
require idempotency keys; reusing a key with different request details is
rejected. Orders and idempotency records in the legacy Express app remain
process-local, so they do not survive a server restart and are not suitable for
multi-instance production order storage.

Payment webhooks are signature-verified, exact duplicates are idempotent, and
conflicting reuse of a provider event ID is rejected. QR redirects reject
private account, order and payment paths and sensitive query parameters.
Client analytics cannot create completed-order or monetary-value events;
completed orders are recorded from the server-side order lifecycle.

Administrative changes to content, staff access, orders, inventory, payments,
promotions, feedback and QR codes are recorded as metadata-only audit events.
Owners and staff with the settings permission can read `/api/admin/audit`.
Audit entries omit credentials, customer details and request payloads and are
stored in the configured Haven data directory.

The Django API provides password-validated customer registration, session
login/logout, authenticated customer reads, CSRF-protected session writes and
DRF throttling. Retrieve a CSRF token from `/api/v1/auth/csrf/` and send it as
`X-CSRFToken` on registration, login and logout. A tested DRF staff permission
class is available for future staff endpoints; it requires an active staff
profile and the corresponding Django group permission. These Django endpoints
are part of the incremental migration; the existing Express/Vite customer
experience remains the current production entry point. Django throttle
counters use the configured cache (local memory by default); use the optional
Redis cache for shared counters across multiple application workers.

## Payment providers

Copy `.env.example` to `.env` and set server-side credentials. Supported
providers are `manual`, `paystack`, and `flutterwave`. The frontend never
receives provider secrets or card credentials.

- `HAVEN_PAYMENT_PROVIDER` selects the provider.
- `PAYSTACK_SECRET_KEY` enables Paystack card and bank methods.
- `FLUTTERWAVE_SECRET_KEY` and `FLUTTERWAVE_WEBHOOK_HASH` enable Flutterwave.
- `HAVEN_ADMIN_TOKEN` is the owner access token for protected administration,
  payment reconciliation and refund operations.
- `HAVEN_NOTIFICATION_PROVIDER=resend` enables status email notifications.
- `RESEND_API_KEY` and `HAVEN_NOTIFICATION_FROM` configure Resend.
- `HAVEN_RIDER_TRACKING_URL` exposes live tracking only when a real
  tracking integration is configured.
- `HAVEN_TABLE_QR_ENABLED=true` enables optional table QR ordering.
- `HAVEN_RESERVATIONS_ENABLED=true` enables the reservation setting only when
  table QR ordering is also enabled. Both remain disabled by default. Dine-in
  has not been confirmed for Haven; enabling these flags alone does not provide
  reservation availability, table assignment or online reservation
  confirmation.
- `HAVEN_PAYMENT_CALLBACK_URL` is the server callback base URL.
- `HAVEN_FRONTEND_URL` is the frontend URL used after verified callbacks.
- `HAVEN_DATA_DIR` selects the private directory for persisted gift, group,
  consent-profile and rewards-ledger records.

Provider callbacks and webhooks are verified by the server. A browser success
page only displays server-retrieved status; it never marks an order paid.

## Search Console and analytics

Set `HAVEN_PUBLIC_URL` to the verified public HTTPS origin. Set
`HAVEN_SEARCH_CONSOLE_VERIFICATION` to the verification token issued by
Google Search Console. Set `HAVEN_ANALYTICS_PROVIDER=ga4` and
`HAVEN_GA_MEASUREMENT_ID` to enable GA4.

After deployment:

1. Verify the website in Google Search Console using the generated meta tag.
2. Submit `https://<public-origin>/sitemap.xml`.
3. Monitor indexed pages, search impressions, clicks and queries.
4. Use the analytics report to review menu engagement and order conversion.

Private accounts, checkout, tracking, administration and personal order pages
are excluded from indexing. The public sitemap contains only indexable Haven
pages. Use verified business details only; the website does not invent
locations, contact details or operating hours.

The Discover & Return experience uses campaign identifiers and privacy-conscious
analytics to measure visits and purchases. QR scans are not presented as a
search-ranking factor. Recommendations use only explicit preferences and
require consent. Rewards participation is optional and can be removed.

## Run locally

```bash
npm install
npm run dev
```

The development command starts Vite and the checkout API. The API is available
through `/api`; `npm start` starts the production server.

## Incremental Next.js and Django migration

The existing Vite/Express application remains the production entry point while
features are migrated and verified. The new stack lives alongside it:

- `apps/web`: Next.js App Router, React and TypeScript.
- `apps/api`: Django and Django REST Framework, with PostgreSQL for production
  and SQLite for local development and tests.
- `apps/api/apps`: separate Django modules for accounts, menu, checkout, orders,
  payments, QR campaigns, SEO/brand content, Haven Moments, rewards,
  promotions, notifications, inventory, analytics, restaurant administration
  and staff.

The first migrated vertical slice is the public Django menu API and the
server-priced checkout quote. The quote recalculates menu and extra prices,
and delivery quotes require delivery to be enabled with an active zone. Other
domain apps provide the migration foundation; they are not yet a replacement
for their existing Express implementations.

On Windows, create the Python environment, install the API requirements and
apply migrations:

```powershell
py -3.14 -m venv apps\api\.venv
.\apps\api\.venv\Scripts\python -m pip install -r apps\api\requirements.txt
.\apps\api\.venv\Scripts\python apps\api\manage.py migrate
```

In the same terminal, activate the environment and start Django:

```powershell
.\apps\api\.venv\Scripts\Activate.ps1
npm run api:dev
```

In another terminal, install and start the separate Next.js app:

```powershell
npm --prefix apps\web install
Copy-Item apps\web\.env.example apps\web\.env.local
npm run web:dev
```

Next reads `DJANGO_API_URL` at runtime (default `http://127.0.0.1:8000`).
The app's brand assets are copied from the existing root `public` directory
before development, build and start, so both frontends use the same source
assets. To import the existing menu into the Django database, run:

```powershell
.\apps\api\.venv\Scripts\python apps\api\manage.py import_legacy_catalog server\catalog.json
```

The import does not overwrite existing Django menu records unless
`--update` is supplied. Continue using the existing Vite/Express commands
(`npm run dev`, `npm run build`, `npm test`) independently.

Production Django uses `config.settings.production` and requires
`DJANGO_SECRET_KEY` (at least 50 characters), `DJANGO_DEBUG=false`, a
PostgreSQL `DATABASE_URL`, and `DJANGO_ALLOWED_HOSTS`. Configure HTTPS/CSRF
trusted origins and the Next server's `DJANGO_API_URL` for the deployment.
Run database migrations as a deployment step, then serve
`config.wsgi:application` with Gunicorn; do not use Django's development server
in production.
Set `DJANGO_FILE_STORAGE_BACKEND` and install
`apps/api/requirements/object-storage.txt` when using S3-compatible media
storage. Redis caching and Celery workers are optional; install
`apps/api/requirements/async.txt` and configure their environment variables
only when asynchronous work or shared caching is needed.

## Validate

```bash
npm run lint
npm run build
npm test
npm run web:build
npm run api:test
```
