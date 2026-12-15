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
  display order, menu categories, optional services and verified contact details
- Haven Moments discovery cards
- Filterable restaurant menu
- Interactive order basket
- Server-validated checkout with delivery, pickup, scheduling, customizations,
  extras, discounts, fees and authoritative kobo totals
- QR menu, packaging, campaign, referral, loyalty and optional table QR
  management with stable redirects, SVG/PNG downloads and print cards
- Privacy-conscious QR analytics for raw scans, unique visitors, landing visits,
  menu views, add-to-cart events, completed orders and attributed sales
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

The administration dashboard currently stores drafts and published settings
in browser local storage. Customer preferences also remain on the current
device. The checkout API validates prices, availability, extras, modifiers,
discounts and fees on the server and ignores client-submitted totals.

Production use requires authenticated administration, a durable backend,
secure account handling, live order history, persistent order storage and
payment integration.

## Payment providers

Copy `.env.example` to `.env` and set server-side credentials. Supported
providers are `manual`, `paystack`, and `flutterwave`. The frontend never
receives provider secrets or card credentials.

- `HAVEN_PAYMENT_PROVIDER` selects the provider.
- `PAYSTACK_SECRET_KEY` enables Paystack card and bank methods.
- `FLUTTERWAVE_SECRET_KEY` and `FLUTTERWAVE_WEBHOOK_HASH` enable Flutterwave.
- `HAVEN_ADMIN_TOKEN` protects reconciliation and refund endpoints.
- `HAVEN_NOTIFICATION_PROVIDER=resend` enables status email notifications.
- `RESEND_API_KEY` and `HAVEN_NOTIFICATION_FROM` configure Resend.
- `HAVEN_RIDER_TRACKING_URL` exposes live tracking only when a real
  tracking integration is configured.
- `HAVEN_TABLE_QR_ENABLED=true` enables optional table QR ordering.
- `HAVEN_PAYMENT_CALLBACK_URL` is the server callback base URL.
- `HAVEN_FRONTEND_URL` is the frontend URL used after verified callbacks.

Provider callbacks and webhooks are verified by the server. A browser success
page only displays server-retrieved status; it never marks an order paid.

## Run locally

```bash
npm install
npm run dev
```

The development command starts Vite and the checkout API. The API is available
through `/api`; `npm start` starts the production server.

## Validate

```bash
npm run lint
npm run build
```