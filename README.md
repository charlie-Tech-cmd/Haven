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