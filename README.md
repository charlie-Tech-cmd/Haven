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
- Business story and official brand footer
- Restaurant structured metadata

The administration dashboard currently stores drafts and published settings
in browser local storage. Production use requires authenticated administration
and a durable backend.

## Run locally

```bash
npm install
npm run dev
```

## Validate

```bash
npm run lint
npm run build
```