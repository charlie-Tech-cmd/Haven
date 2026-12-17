import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import type {
  AdminSettings,
  BrandContent,
  PageMetadata,
  SitePolicies,
} from './content'
import {
  brandContentKey,
  defaultBrandContent,
  defaultPageMetadata,
  defaultSitePolicies,
  defaultSettings,
  draftBrandContentKey,
  draftPoliciesKey,
  draftSettingsKey,
  readStored,
  settingsKey,
  writeStored,
} from './content'
import type {
  CustomerProfile,
  HavenMoment,
  MenuItem,
} from './experience'
import {
  customerKey,
  defaultCustomerProfile,
  defaultMenuItems,
  defaultMoments,
  favoritesKey,
  menuKey,
  momentsKey,
} from './experience'
import type { CartAdd, CartEntry } from './cart'
import { cartEntryKey } from './cart'
import {
  getLastOrderReference,
  getOrderAccessToken,
} from './order-access'
import { CheckoutPage } from './Checkout'
import { AdminOperationsDashboard, KitchenDisplay } from './AdminOperations'
import {
  GiftStatusPage,
  GiftOrderPage,
  GroupOrderPage,
  RewardsAdminPanel,
  RewardsPage,
} from './OrderServices'
import './App.css'

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void
  }
}

const currentYear = new Date().getFullYear()

function normalizedPhone(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.startsWith('0') && digits.length === 11) {
    return `234${digits.slice(1)}`
  }
  return digits
}

function socialLinkText(platform: string, url: string) {
  const handle = new URL(url).pathname.split('/').filter(Boolean)[0] ?? platform
  const name = platform === 'instagram'
    ? `@${handle}`
    : handle
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
  const platformName = platform === 'instagram'
    ? 'Instagram'
    : platform === 'facebook'
      ? 'Facebook'
      : platform
  return `${platformName}: ${name} — ${url}`
}

const momentImageDetails: Record<
  string,
  { src: string; alt: string }
> = {
  'family-meal': {
    src: '/family-meal.jpg',
    alt: 'A Nigerian family sharing a generous meal together',
  },
  'quick-lunch': {
    src: '/quick-lunch.jpg',
    alt: 'A freshly prepared Nigerian quick lunch with rice, grilled fish and vegetables',
  },
  'date-night': {
    src: '/date-night.jpg',
    alt: 'A couple enjoying an intimate candlelit dinner',
  },
  celebration: {
    src: '/celebration.jpg',
    alt: 'A premium tray of colourful Nigerian small chops',
  },
  'office-meal': {
    src: '/office-meal.jpg',
    alt: 'Colleagues enjoying individual meals together in a professional office',
  },
  'comfort-meal': {
    src: '/comfort-meal.jpg',
    alt: 'Authentic Nigerian egusi soup served with pounded yam',
  },
  'send-someone-a-meal': {
    src: '/send-someone-a-meal.jpg',
    alt: 'A Nigerian man carrying a meal delivery with Haven-branded packaging',
  },
}

const faqItems = [
  {
    question: 'How do I place an order?',
    answer:
      'Explore the menu, choose a meal and add it to your basket. Checkout availability depends on the service options enabled by Haven.',
  },
  {
    question: 'Can I request a meal for an occasion?',
    answer:
      'Use Haven Moments to explore meals for family tables, quick lunches, celebrations and gifts.',
  },
  {
    question: 'Where does Haven currently serve?',
    answer:
      'The initial market is Nigeria. Exact delivery and pickup areas are published by the administrator when verified.',
  },
  {
    question: 'How can I update my business information?',
    answer:
      'The Haven administration dashboard lets an authorized owner edit draft brand content and publish approved changes.',
  },
]

function formatNaira(priceKobo: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(priceKobo / 100)
}

function isVideoMedia(source: string) {
  return /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(source)
}

function MenuMedia({
  source,
  alt,
  controls = false,
}: {
  source: string
  alt: string
  controls?: boolean
}) {
  if (isVideoMedia(source)) {
    return (
      <video
        src={source}
        aria-label={alt}
        muted
        playsInline
        preload="metadata"
        controls={controls}
      />
    )
  }
  return <img src={source} alt={alt} />
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function currentCampaignCode() {
  return new URLSearchParams(window.location.search).get('campaign')
}

function currentAttributionSource(): 'qr' | 'organic_search' | 'direct' | 'unknown' {
  if (currentCampaignCode()) return 'qr'
  if (!document.referrer) return 'direct'
  try {
    const referrer = new URL(document.referrer)
    if (referrer.origin === window.location.origin) return 'direct'
    if (
      /(^|\.)google\./i.test(referrer.hostname) ||
      /(^|\.)bing\./i.test(referrer.hostname) ||
      /(^|\.)duckduckgo\./i.test(referrer.hostname) ||
      /(^|\.)yahoo\./i.test(referrer.hostname)
    ) {
      return 'organic_search'
    }
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

function trackQrEvent(
  event: 'landing' | 'menu_view' | 'add_to_cart',
  code = currentCampaignCode(),
) {
  if (!code) return
  void fetch('/api/analytics/qr-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event,
      code,
      eventId: crypto.randomUUID(),
    }),
  }).catch(() => undefined)
}

function trackAnalyticsEvent(
  event:
    | 'organic_landing'
    | 'menu_view'
    | 'moment_view'
    | 'add_to_cart',
  details: Record<string, string | number> = {},
) {
  const eventId = crypto.randomUUID()
  const source = currentAttributionSource()
  void fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event,
      eventId,
      source,
      page: window.location.pathname,
      ...details,
    }),
  }).catch(() => undefined)
  if (typeof window.gtag === 'function') {
    window.gtag('event', event, {
      event_id: eventId,
      source,
      ...details,
    })
  }
}

function ScrollToTop() {
  const location = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname])
  return null
}

function DocumentSeo({
  menuItems,
  moments,
  pageMetadata,
}: {
  menuItems: MenuItem[]
  moments: HavenMoment[]
  pageMetadata: Record<string, PageMetadata>
}) {
  const location = useLocation()
  useEffect(() => {
    const path = location.pathname
    const item = menuItems.find((candidate) => `/menu/${candidate.slug}` === path)
    const moment = moments.find((candidate) => `/moments/${candidate.id}` === path)
    const publicTitles: Record<string, { title: string; description: string }> = {
      '/': {
        title: 'Haven Kitchen Concept | where Taste meet satisfaction',
        description:
          'Discover delicious meals, explore the Haven menu and enjoy convenient food experiences made with you in mind.',
      },
      '/menu': {
        title: 'Haven Menu | Nigerian Meals and Food Ordering',
        description:
          'Browse Haven meals, prices, availability and useful menu information.',
      },
      '/moments': {
        title: 'Haven Moments | Meals for Every Occasion',
        description:
          'Discover Haven meals for family meals, quick lunches, celebrations, office orders and gifts.',
      },
      '/about': {
        title: 'About Haven Kitchen Concept',
        description:
          'Learn about Haven Kitchen Concept, warm hospitality and convenient food experiences.',
      },
      '/mission': {
        title: 'Our Mission | Haven Kitchen Concept',
        description:
          'Read the Haven Kitchen Concept mission for quality meals and thoughtful service.',
      },
      '/vision': {
        title: 'Our Vision | Haven Kitchen Concept',
        description:
          'Read the Haven Kitchen Concept vision for a trusted, memorable food brand.',
      },
      '/values': {
        title: 'Our Core Values | Haven Kitchen Concept',
        description:
          'Explore Haven Kitchen Concept core values and principles.',
      },
      '/contact': {
        title: 'Contact Haven Kitchen Concept',
        description:
          'Contact Haven using verified business details published by the business.',
      },
      '/faq': {
        title: 'Haven FAQ | Ordering and Menu Information',
        description:
          'Read frequently asked questions about the Haven menu and ordering experience.',
      },
    }
    const defaultMetadata = item
      ? {
          title: `${item.name} | Haven Kitchen Concept`,
          description: item.description,
        }
      : undefined
    const metadata =
      pageMetadata[path] ??
      defaultMetadata ??
      (moment
        ? {
            title: `${moment.title} | Haven Moments`,
            description: moment.description,
          }
        : publicTitles[path] ?? {
            title: 'Haven Kitchen Concept',
            description:
              'Discover Haven meals and convenient food experiences.',
          })
    document.title = metadata.title
    const description = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    )
    description?.setAttribute('content', metadata.description)
    let canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    )
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.append(canonical)
    }
    canonical?.setAttribute(
      'href',
      `${window.location.origin}${path}`,
    )
    const privatePaths = [
      '/account',
      '/checkout',
      '/track-order',
      '/admin',
      '/kitchen',
      '/feedback',
      '/packaging',
      '/promotions',
      '/gift-meals',
      '/reservations',
      '/catering',
    ]
    if (
      !privatePaths.includes(path) &&
      !sessionStorage.getItem('haven-organic-landing')
    ) {
      sessionStorage.setItem('haven-organic-landing', '1')
      trackAnalyticsEvent('organic_landing')
    }
    let robots = document.querySelector<HTMLMetaElement>(
      'meta[name="robots"]',
    )
    if (!robots) {
      robots = document.createElement('meta')
      robots.name = 'robots'
      document.head.append(robots)
    }
    robots?.setAttribute(
      'content',
      privatePaths.includes(path)
        ? 'noindex,nofollow,noarchive'
        : 'index,follow',
    )
  }, [location.pathname, menuItems, moments, pageMetadata])
  return null
}

function Header({
  cartCount,
  onOpenCart,
}: {
  cartCount: number
  onOpenCart: () => void
}) {
  const [open, setOpen] = useState(false)
  const navToggleRef = useRef<HTMLButtonElement>(null)

  return (
    <header className="site-header">
      <Link className="brand" to="/" aria-label="Haven Kitchen Concept home">
        <img className="brand-logo" src="/haven-logo.svg" alt="" />
      </Link>
      <button
        ref={navToggleRef}
        className="nav-toggle"
        type="button"
        aria-label={open ? 'Close navigation' : 'Open navigation'}
        aria-expanded={open}
        aria-controls="primary-navigation"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            navToggleRef.current?.focus()
          }
        }}
      >
        <span />
        <span />
      </button>
      <nav
        id="primary-navigation"
        className={open ? 'nav-links nav-open' : 'nav-links'}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            navToggleRef.current?.focus()
          }
        }}
      >
        <NavLink to="/" end onClick={() => setOpen(false)}>Home</NavLink>
        <NavLink to="/menu" onClick={() => setOpen(false)}>Menu</NavLink>
        <NavLink to="/track-order" onClick={() => setOpen(false)}>Orders</NavLink>
        <NavLink to="/rewards" onClick={() => setOpen(false)}>Rewards</NavLink>
        <NavLink to="/account" onClick={() => setOpen(false)}>Profile</NavLink>
        <NavLink to="/moments" onClick={() => setOpen(false)}>Haven Moments</NavLink>
        <NavLink to="/about" onClick={() => setOpen(false)}>About</NavLink>
        <NavLink to="/contact" onClick={() => setOpen(false)}>Contact</NavLink>
        <button
          className="header-order"
          type="button"
          onClick={() => {
            setOpen(false)
            onOpenCart()
          }}
        >
          <span className="cart-symbol">▱</span>
          Order
          {cartCount > 0 && <b>{cartCount}</b>}
        </button>
      </nav>
    </header>
  )
}

function Footer({ settings }: { settings: AdminSettings }) {
  const contact = settings.contact
  const whatsappNumber = contact.whatsapp.replace(/\D/g, '')
  const whatsappDisplayNumber =
    normalizedPhone(contact.phone) === normalizedPhone(whatsappNumber)
      ? contact.phone
      : contact.whatsapp
  const showTelephone =
    Boolean(contact.phone) &&
    (!whatsappNumber || normalizedPhone(contact.phone) !== normalizedPhone(whatsappNumber))
  return (
    <footer>
      <div>
        <Link className="brand footer-logo" to="/">
          <img className="brand-logo" src="/haven-logo.svg" alt="Haven Kitchen Concept" />
        </Link>
        <p className="footer-tagline">“where Taste meet satisfaction”</p>
      </div>
      <div className="footer-links">
        <Link to="/menu">Menu</Link>
        <Link to="/moments">Haven Moments</Link>
        <Link to="/about">About Haven</Link>
        <Link to="/faq">FAQ</Link>
        <Link to="/track-order">Track order</Link>
        <Link to="/terms">Ordering policies</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/delivery-pickup">Delivery and pickup</Link>
      </div>
      <div className="footer-contact">
        <strong>Haven Kitchen Concept</strong>
        {contact.serviceArea && <span>{contact.serviceArea}</span>}
        {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
        {showTelephone && <a href={`tel:${contact.phone}`}>{contact.phone}</a>}
        {whatsappNumber.length >= 7 && (
          <a
            href={`https://wa.me/${whatsappNumber}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp: {whatsappDisplayNumber}
          </a>
        )}
        {Object.entries(settings.socialLinks)
          .filter(([, url]) => Boolean(url))
          .map(([platform, url]) => (
            <a key={platform} href={url} target="_blank" rel="noreferrer">
              {socialLinkText(platform, url)}
            </a>
          ))}
        {!contact.email &&
          !contact.phone &&
          !contact.address &&
          !contact.hours &&
          whatsappNumber.length < 7 &&
          !Object.values(settings.socialLinks).some(Boolean) && (
          <small>Verified contact details are pending publication.</small>
          )}
        <small>© {currentYear} Haven Kitchen Concept</small>
      </div>
    </footer>
  )
}

function PageHero({
  kicker,
  title,
  description,
}: {
  kicker: string
  title: string
  description: string
}) {
  return (
    <section className="page-hero">
      <span className="section-kicker">{kicker}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </section>
  )
}

function Home({
  brand,
  settings,
  menuItems,
  moments,
  onAdd,
}: {
  brand: BrandContent
  settings: AdminSettings
  menuItems: MenuItem[]
  moments: HavenMoment[]
  onAdd: CartAdd
}) {
  const featured = menuItems.filter((item) => item.featured)
  return (
    <>
      <section className="hero-section">
        <div className="hero-copy">
          <span className="eyebrow">Haven Kitchen Concept</span>
          <h1>
            where Taste meet <em>satisfaction</em>
          </h1>
          <p>
            Discover delicious meals, explore our menu, and enjoy a convenient
            food experience made with you in mind.
          </p>
          <div className="hero-actions">
            <Link className="primary-button" to="/menu">
              Explore Menu <span>→</span>
            </Link>
            <Link className="secondary-button" to="/menu">
              Order Now
            </Link>
          </div>
          <Link className="discover-link" to="/moments">
            Discover Haven ↓
          </Link>
        </div>
        <div className="hero-visual">
          <img
            src="https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=1400&q=90"
            alt="A colourful table of freshly prepared dishes"
          />
          <span>Made for real moments</span>
        </div>
      </section>

      <section className="section-block" id="featured">
        <div className="section-heading">
          <div>
            <span className="section-kicker">Featured meals</span>
            <h2>Selected for your next moment.</h2>
          </div>
          <p>
            A current selection of meals, with availability and pricing shown
            clearly.
          </p>
        </div>
        <div className="meal-grid">
          {featured.map((item) => (
            <article className="meal-card" key={item.id}>
              <Link to={`/menu/${item.slug}`}>
                <MenuMedia source={item.image} alt={item.name} controls />
              </Link>
              <div>
                <span className="availability">{item.available ? 'Available' : 'Unavailable'}</span>
                <h3>
                  <Link to={`/menu/${item.slug}`}>{item.name}</Link>
                </h3>
                <p>{item.description}</p>
                <div className="meal-card-footer">
                  <strong>{formatNaira(item.priceKobo)}</strong>
                  <button
                    type="button"
                    disabled={!item.available}
                    onClick={() => onAdd(item.id)}
                  >
                    {item.available ? 'Add +' : 'Unavailable'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="category-section">
        <div className="section-heading">
          <div>
            <span className="section-kicker">Explore our menu</span>
            <h2>Find a flavour for today.</h2>
          </div>
          <Link className="text-link" to="/menu">
            View complete menu →
          </Link>
        </div>
        <div className="category-grid">
          {settings.categories.map((category, index) => (
            <Link key={category} to="/menu" className={`category-card category-${index}`}>
              <span>0{index + 1}</span>
              <strong>{category}</strong>
              <small>Explore meals →</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="moments-section">
        <div className="section-heading">
          <div>
            <span className="section-kicker">Haven Moments</span>
            <h2>What are you gathering for?</h2>
          </div>
          <p>
            Occasion-based discovery helps you find meals that feel right for
            the moment.
          </p>
        </div>
        <div className="moments-grid">
          {moments.filter((moment) => moment.active).map((moment, index) => (
            <Link className="moment-card" to="/moments" key={moment.title}>
              <span>0{index + 1}</span>
              <strong>{moment.title}</strong>
              <small>{moment.description}</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="why-section">
        <div>
          <span className="section-kicker">Why Haven?</span>
          <h2>Made for quality, care and convenience.</h2>
        </div>
        <div className="why-grid">
          {[
            ['Food quality', 'Thoughtful preparation and attention to detail.'],
            ['Warm service', 'A customer experience built around genuine care.'],
            ['Convenience', 'Clear choices and simple ways to order.'],
            ['Satisfaction', 'A commitment to making every meal worthwhile.'],
          ].map(([title, copy]) => (
            <div key={title}>
              <strong>{title}</strong>
              <p>{copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="story-preview">
        <div className="story-image">
          <img
            src="https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1200&q=85"
            alt="A cook preparing food in a warm kitchen"
          />
        </div>
        <div>
          <span className="section-kicker">About Haven Kitchen Concept</span>
          <h2>Food can create a feeling of belonging.</h2>
          <p>
            Haven brings the warmth of a trusted kitchen to a clear, convenient
            digital experience built for Nigeria.
          </p>
          <Link className="text-link" to="/about">
            Read our story →
          </Link>
        </div>
      </section>

      <section className="discover-return-section">
        <div>
          <span className="section-kicker">Discover & Return</span>
          <h2>A journey that starts with a meal.</h2>
          <p>
            Search for a meal, explore Haven, place an order and use the branded
            packaging QR to reorder, give feedback or discover another moment.
          </p>
        </div>
        <ol>
          <li><span>01</span><strong>Discover</strong><small>Find Haven through a public meal page or search.</small></li>
          <li><span>02</span><strong>Order</strong><small>Explore the menu and place a supported order.</small></li>
          <li><span>03</span><strong>Scan</strong><small>Use a branded packaging QR for a useful next action.</small></li>
          <li><span>04</span><strong>Return</strong><small>Reorder, share feedback or join rewards with consent.</small></li>
        </ol>
        <p className="journey-privacy">
          Campaign attribution measures visits and purchases without claiming
          that QR scans improve search rankings. Haven does not send unsolicited
          marketing messages.
        </p>
      </section>

      <section className="brand-preview">
        <div>
          <span className="section-kicker">Our mission</span>
          <p>{brand.mission}</p>
          <Link to="/mission">Read mission →</Link>
        </div>
        <div>
          <span className="section-kicker">Our vision</span>
          <p>{brand.vision}</p>
          <Link to="/vision">Read vision →</Link>
        </div>
        <div>
          <span className="section-kicker">Core values</span>
          <p>
            {brand.values
              .slice(0, 3)
              .map((value) => value.title)
              .join(' · ')}
          </p>
          <Link to="/values">Explore values →</Link>
        </div>
      </section>

      <section className="favorites-section">
        <div className="section-heading">
          <div>
            <span className="section-kicker">Customer favorites</span>
            <h2>Selected Haven favourites.</h2>
          </div>
          <p>
            Reliable sales data is not yet available, so these dishes are
            administrator-selected favourites.
          </p>
        </div>
        <div className="favorite-row">
          {menuItems.slice(0, 3).map((item) => (
            <Link to={`/menu/${item.slug}`} key={item.id}>
              <MenuMedia source={item.image} alt="" />
              <span>
                <strong>{item.name}</strong>
                <small>{formatNaira(item.priceKobo)}</small>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="testimonial-section">
        <span className="section-kicker">Customer testimonials</span>
        <h2>Genuine feedback, published with permission.</h2>
        <p>
          Haven has not yet published authorized customer testimonials. No
          testimonial is shown until it is genuine and approved.
        </p>
      </section>

      <section className="order-cta">
        <span>Order from Haven</span>
        <h2>Let’s make your next meal memorable.</h2>
        <Link className="primary-button light" to="/menu">
          Explore Menu <span>→</span>
        </Link>
      </section>
    </>
  )
}

function MenuPage({
  settings,
  menuItems,
  onAdd,
}: {
  settings: AdminSettings
  menuItems: MenuItem[]
  onAdd: CartAdd
}) {
  const location = useLocation()
  const tableId = new URLSearchParams(location.search).get('table')
  const { category: categoryParam } = useParams()
  const routeCategory = categoryParam
    ? settings.categories.find(
        (category) => slugify(category) === categoryParam,
      )
    : undefined
  const [selectedCategory, setSelectedCategory] = useState('All')
  const category = routeCategory ?? selectedCategory
  const [search, setSearch] = useState('')
  const [maxPrice, setMaxPrice] = useState(15000)
  const [availability, setAvailability] = useState('All')
  const [dietary, setDietary] = useState('All')
  const [sort, setSort] = useState('Popular')
  const [favorites, setFavorites] = useState<number[]>(() =>
    readStored(favoritesKey, []),
  )
  useEffect(() => {
    trackQrEvent('menu_view')
    trackAnalyticsEvent('menu_view')
  }, [])
  const visible = useMemo(() => {
    const result = menuItems.filter((item) => {
      const matchesSearch = `${item.name} ${item.description}`
        .toLowerCase()
        .includes(search.toLowerCase())
      const matchesCategory =
        category === 'All' || item.category === category
      const matchesPrice = item.priceKobo <= maxPrice * 100
      const matchesAvailability =
        availability === 'All' ||
        (availability === 'Available' ? item.available : !item.available)
      const matchesDietary =
        dietary === 'All' || item.dietary.includes(dietary)
      return (
        matchesSearch &&
        matchesCategory &&
        matchesPrice &&
        matchesAvailability &&
        matchesDietary
      )
    })
    return sort === 'Popular'
      ? result.sort((a, b) => b.popularity - a.popularity)
      : result.sort((a, b) => a.priceKobo - b.priceKobo)
  }, [availability, category, dietary, maxPrice, menuItems, search, sort])

  function toggleFavorite(id: number) {
    setFavorites((current) => {
      const next = current.includes(id)
        ? current.filter((itemId) => itemId !== id)
        : [...current, id]
      writeStored(favoritesKey, next)
      return next
    })
  }
  return (
    <>
      <PageHero
        kicker="The Haven menu"
        title="Choose what calls to you."
        description="Familiar favourites and thoughtful plates, prepared fresh for your next moment."
      />
      {tableId && (
        <p className="table-order-note" role="status">
          Table <strong>{tableId}</strong> identified. Table ordering is
          available only when Haven has enabled dine-in service.
        </p>
      )}
      <section className="content-section">
        <div className="menu-filter-panel">
          <label>
            Search
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search meals or descriptions"
            />
          </label>
          <label>
            Maximum price
            <input
              type="range"
              min="2000"
              max="15000"
              step="500"
              value={maxPrice}
              onChange={(event) => setMaxPrice(Number(event.target.value))}
            />
            <span>{formatNaira(maxPrice * 100)}</span>
          </label>
          <label>
            Availability
            <select
              value={availability}
              onChange={(event) => setAvailability(event.target.value)}
            >
              <option>All</option>
              <option>Available</option>
              <option>Unavailable</option>
            </select>
          </label>
          <label>
            Dietary
            <select
              value={dietary}
              onChange={(event) => setDietary(event.target.value)}
            >
              <option>All</option>
              {Array.from(new Set(menuItems.flatMap((item) => item.dietary))).map(
                (value) => <option key={value}>{value}</option>,
              )}
            </select>
          </label>
          <label>
            Sort
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option>Popular</option>
              <option>Price</option>
            </select>
          </label>
        </div>
        <div className="category-tabs">
          {['All', ...settings.categories].map((item) => (
            <button
              type="button"
              className={category === item ? 'active' : ''}
              key={item}
              onClick={() => setSelectedCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="meal-grid">
          {visible.map((item) => (
            <article className="meal-card" key={item.id}>
              <Link to={`/menu/${item.slug}`}>
                <MenuMedia source={item.image} alt={item.name} controls />
              </Link>
              <div>
                <span className="availability">{item.available ? 'Available' : 'Unavailable'}</span>
                <button
                  className="favorite-toggle"
                  type="button"
                  onClick={() => toggleFavorite(item.id)}
                  aria-label={
                    favorites.includes(item.id)
                      ? `Remove ${item.name} from favorites`
                      : `Add ${item.name} to favorites`
                  }
                >
                  {favorites.includes(item.id) ? '♥' : '♡'}
                </button>
                <h3>
                  <Link to={`/menu/${item.slug}`}>{item.name}</Link>
                </h3>
                <p>{item.description}</p>
                <div className="meal-card-footer">
                  <strong>{formatNaira(item.priceKobo)}</strong>
                  <button
                    type="button"
                    disabled={!item.available}
                    onClick={() => onAdd(item.id)}
                  >
                    {item.available ? 'Add +' : 'Unavailable'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}

function FoodDetail({
  menuItems,
  onAdd,
}: {
  menuItems: MenuItem[]
  onAdd: CartAdd
}) {
  const { slug } = useParams()
  const item = menuItems.find((meal) => meal.slug === slug)
  const [favorites, setFavorites] = useState<number[]>(() =>
    readStored(favoritesKey, []),
  )
  const [selectedExtras, setSelectedExtras] = useState<string[]>([])
  const [selectedModifiers, setSelectedModifiers] = useState<
    Record<string, string>
  >({})
  if (!item) {
    return <PageHero kicker="Menu" title="Meal not found" description="This meal is not on the current menu." />
  }
  const selectedItem = item
  const suggested = menuItems.filter((meal) =>
    selectedItem.suggestedItemIds.includes(meal.id),
  )
  function toggleFavorite() {
    setFavorites((current) => {
      const next = current.includes(selectedItem.id)
        ? current.filter((id) => id !== selectedItem.id)
        : [...current, selectedItem.id]
      writeStored(favoritesKey, next)
      return next
    })
  }
  return (
    <>
      <section className="detail-section">
        <div>
          <MenuMedia source={item.image} alt={item.name} controls />
        </div>
        <div>
          <span className="section-kicker">{item.category}</span>
          <h1>{item.name}</h1>
          <p>{item.description}</p>
          <div className="detail-meta">
            <strong>{formatNaira(item.priceKobo)}</strong>
            <span>{item.available ? 'Available' : 'Unavailable'}</span>
          </div>
          <div className="detail-facts">
            <div><strong>Portion</strong><span>{item.portion}</span></div>
            <div>
              <strong>Preparation</strong>
              <span>{item.preparationMinutes ? `${item.preparationMinutes} minutes` : 'Ask Haven'}</span>
            </div>
            <div>
              <strong>Dietary</strong>
              <span>{item.dietary.join(', ') || 'Not specified'}</span>
            </div>
          </div>
          <div className="detail-actions">
            <button
              className="primary-button"
              type="button"
              disabled={!item.available}
              onClick={() =>
                onAdd(item.id, selectedExtras, selectedModifiers)
              }
            >
              {item.available ? 'Add to order +' : 'Unavailable'}
            </button>
            <button type="button" onClick={toggleFavorite}>
              {favorites.includes(item.id) ? '♥ Favorite' : '♡ Add favorite'}
            </button>
          </div>
        </div>
      </section>
      <section className="detail-information">
        <article>
          <h2>Ingredients</h2>
          <p>{item.ingredients.join(', ') || 'Ingredients are not yet published.'}</p>
        </article>
        <article>
          <h2>Allergens</h2>
          <p>{item.allergens.join(', ') || 'No allergens have been recorded.'}</p>
        </article>
        <article>
          <h2>Extras</h2>
          {item.extras.length ? item.extras.map((extra) => (
            <label className="detail-option" key={extra.id}>
              <input
                type="checkbox"
                checked={selectedExtras.includes(extra.id)}
                onChange={(event) =>
                  setSelectedExtras((current) =>
                    event.target.checked
                      ? [...current, extra.id]
                      : current.filter((id) => id !== extra.id),
                  )
                }
              />
              <span>{extra.name} · {formatNaira(extra.priceKobo)}</span>
            </label>
          )) : <p>No extras are currently configured.</p>}
        </article>
        <article>
          <h2>Modifiers</h2>
          {item.modifiers.length ? item.modifiers.map((modifier) => (
            <label className="detail-option" key={modifier.id}>
              <span>{modifier.name}</span>
              <select
                value={selectedModifiers[modifier.id] ?? ''}
                onChange={(event) =>
                  setSelectedModifiers((current) => ({
                    ...current,
                    [modifier.id]: event.target.value,
                  }))
                }
              >
                <option value="">Choose an option</option>
                {modifier.options.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
          )) : <p>No modifiers are currently configured.</p>}
        </article>
      </section>
      {suggested.length > 0 && (
        <section className="suggested-section">
          <h2>Suggested combinations</h2>
          <div>
            {suggested.map((meal) => (
              <Link key={meal.id} to={`/menu/${meal.slug}`}>
                <img src={meal.image} alt="" />
                <strong>{meal.name}</strong>
                <span>{formatNaira(meal.priceKobo)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function BrandPage({
  type,
  brand,
}: {
  type: 'about' | 'mission' | 'vision' | 'values'
  brand: BrandContent
}) {
  if (type === 'about') {
    return (
      <>
        <PageHero
          kicker="About Haven"
          title="A warm digital kitchen for real moments."
          description="Haven Kitchen Concept brings thoughtful food, clear discovery and genuine hospitality together."
        />
        <section className="long-copy">
          <h2>Our story</h2>
          <p>
            Haven is designed to make it easier to discover and order from Haven
            Kitchen Concept while preserving the warmth and care of a trusted
            food brand.
          </p>
          <p>
            The platform connects food discovery, occasion-based choices and
            convenient ordering without presenting services Haven does not
            currently offer.
          </p>
          <Link className="text-link" to="/mission">Explore our mission →</Link>
        </section>
      </>
    )
  }
  if (type === 'mission') {
    return (
      <>
        <PageHero kicker="Our mission" title="Why Haven exists." description={brand.mission} />
        <section className="long-copy">
          <h2>Serving every customer with care</h2>
          <p>
            This statement is an editable draft maintained by the business owner
            through the Haven administration dashboard.
          </p>
        </section>
      </>
    )
  }
  if (type === 'vision') {
    return (
      <>
        <PageHero kicker="Our vision" title="Where Haven is going." description={brand.vision} />
        <section className="long-copy">
          <h2>A trusted and memorable food brand</h2>
          <p>
            This statement is an editable draft maintained by the business owner
            through the Haven administration dashboard.
          </p>
        </section>
      </>
    )
  }
  return (
    <>
      <PageHero
        kicker="Our core values"
        title="The principles behind every Haven experience."
        description="These draft values guide how Haven prepares, serves and connects."
      />
      <section className="values-grid">
        {brand.values.map((value, index) => (
          <article key={value.id}>
            <span>0{index + 1}</span>
            <h2>{value.title}</h2>
            <p>{value.description}</p>
          </article>
        ))}
      </section>
    </>
  )
}

function MomentsPage({
  moments,
  menuItems,
}: {
  moments: HavenMoment[]
  menuItems: MenuItem[]
}) {
  const { slug } = useParams()
  const selectedMoment = slug
    ? moments.find((moment) => moment.id === slug)
    : null
  if (selectedMoment) {
    const curated = menuItems.filter((item) =>
      selectedMoment.itemIds.includes(item.id),
    )
    return (
      <>
        <PageHero
          kicker="Haven Moment"
          title={selectedMoment.title}
          description={selectedMoment.description}
        />
        <section className="moments-page-grid">
          {curated.map((item) => (
            <Link to={`/menu/${item.slug}`} key={item.id}>
              <MenuMedia source={item.image} alt={item.name} controls />
              <h2>{item.name}</h2>
              <p>{formatNaira(item.priceKobo)}</p>
            </Link>
          ))}
        </section>
      </>
    )
  }
  return (
    <>
      <PageHero
        kicker="Haven Moments"
        title="Find food for the moment."
        description="Tell us what your day looks like and discover a meal that fits."
      />
      <section className="moments-page-grid">
        {moments.filter((moment) => moment.active).map((moment, index) => {
          const curated = menuItems.filter((item) =>
            moment.itemIds.includes(item.id),
          )
          const imageDetails = momentImageDetails[moment.id]
          const fallbackItem = curated[0]
          const imageSource = imageDetails?.src ?? fallbackItem?.image
          const imageAlt =
            imageDetails?.alt ??
            `${moment.title}: ${fallbackItem?.name ?? 'Haven meal'}`
          return (
            <article className="moment-card" key={moment.id}>
              {imageSource && (
                <div className="moment-card-image">
                  <img
                    src={imageSource}
                    alt={imageAlt}
                    width="1600"
                    height="900"
                    loading="lazy"
                    decoding="async"
                  />
                  <span>0{index + 1}</span>
                </div>
              )}
              <div className="moment-card-content">
                <h2>{moment.title}</h2>
                <p>{moment.description}</p>
                <div className="moment-meals">
                  {curated.map((item) => (
                    <Link to={`/menu/${item.slug}`} key={item.id}>
                      {item.name} · {formatNaira(item.priceKobo)}
                    </Link>
                  ))}
                </div>
                {moment.scheduledService && (
                  <small>Scheduled pickup or delivery can be requested where available.</small>
                )}
                <Link to={`/moments/${moment.id}`}>Explore this Moment →</Link>
              </div>
            </article>
          )
        })}
      </section>
    </>
  )
}

function ContactPage({
  settings,
  policies,
}: {
  settings: AdminSettings
  policies: SitePolicies
}) {
  const contact = settings.contact
  const whatsappNumber = contact.whatsapp.replace(/\D/g, '')
  const whatsappDisplayNumber =
    normalizedPhone(contact.phone) === normalizedPhone(whatsappNumber)
      ? contact.phone
      : contact.whatsapp
  const showTelephone =
    Boolean(contact.phone) &&
    (!whatsappNumber || normalizedPhone(contact.phone) !== normalizedPhone(whatsappNumber))
  const socialLinks = Object.entries(settings.socialLinks).filter(
    ([, url]) => Boolean(url),
  )
  return (
    <>
      <PageHero
        kicker="Contact Haven"
        title="Let’s stay connected."
        description="Reach Haven using the business details and service information published here."
      />
      <section className="contact-grid">
        <div>
          <h2>Business information</h2>
          <dl>
            {contact.serviceArea && (
              <>
                <dt>Service area</dt>
                <dd>{contact.serviceArea}</dd>
              </>
            )}
            {contact.email && (
              <>
                <dt>Email</dt>
                <dd><a href={`mailto:${contact.email}`}>{contact.email}</a></dd>
              </>
            )}
            {showTelephone && (
              <>
                <dt>Telephone</dt>
                <dd><a href={`tel:${contact.phone}`}>{contact.phone}</a></dd>
              </>
            )}
            {contact.address && (
              <>
                <dt>Address</dt>
                <dd>{contact.address}</dd>
              </>
            )}
            {contact.hours && (
              <>
                <dt>Opening hours</dt>
                <dd>{contact.hours}</dd>
              </>
            )}
          </dl>
          {whatsappNumber.length >= 7 && (
            <a
              className="contact-whatsapp"
              href={`https://wa.me/${whatsappNumber}`}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp: {whatsappDisplayNumber}
            </a>
          )}
          {socialLinks.length > 0 && (
            <nav className="contact-social-links" aria-label="Haven social media">
              {socialLinks.map(([platform, url]) => (
                <a key={platform} href={url} target="_blank" rel="noreferrer">
                  {socialLinkText(platform, url)}
                </a>
              ))}
            </nav>
          )}
          {!contact.email &&
            !contact.phone &&
            !contact.address &&
            !contact.hours &&
            whatsappNumber.length < 7 &&
            socialLinks.length === 0 && (
              <p className="contact-pending">
                Verified contact information has not yet been published.
              </p>
            )}
        </div>
        <div className="contact-note">
          <span>H</span>
          <h2>Policies and support</h2>
          <p>
            {policies.published
              ? 'Review Haven’s current ordering and customer policies.'
              : 'Policy information is a working draft and is being reviewed.'}
          </p>
          <div className="contact-policy-links">
            <Link to="/terms">Ordering, cancellations and refunds</Link>
            <Link to="/delivery-pickup">Delivery and pickup</Link>
            <Link to="/privacy">Privacy and feedback</Link>
            <Link to="/feedback">Share feedback with Haven</Link>
          </div>
        </div>
      </section>
    </>
  )
}

function FAQPage() {
  return (
    <>
      <PageHero
        kicker="Frequently asked questions"
        title="Helpful answers, clearly stated."
        description="Information about the current Haven experience."
      />
      <section className="faq-list">
        {faqItems.map((item) => (
          <details key={item.question}>
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </section>
    </>
  )
}

function PackagingLanding() {
  const campaign = currentCampaignCode()
  useEffect(() => {
    trackQrEvent('landing')
  }, [])

  async function shareHaven() {
    const shareData = {
      title: 'Haven Kitchen Concept',
      text: 'Discover Haven — where Taste meet satisfaction',
      url: window.location.origin,
    }
    if (navigator.share) {
      await navigator.share(shareData)
      return
    }
    await navigator.clipboard.writeText(shareData.url)
  }

  return (
    <>
      <PageHero
        kicker="From your Haven packaging"
        title="Your next Haven moment starts here."
        description="Order again, explore something new, share feedback or discover an eligible reward."
      />
      <section className="packaging-actions">
        <Link to="/account">
          <span>01</span>
          <strong>Order Again</strong>
          <small>Use your saved Haven account where available.</small>
        </Link>
        <Link to={`/menu${campaign ? `?campaign=${encodeURIComponent(campaign)}` : ''}`}>
          <span>02</span>
          <strong>Explore New Meals</strong>
          <small>Browse the complete Haven menu.</small>
        </Link>
        <Link to={`/feedback${campaign ? `?campaign=${encodeURIComponent(campaign)}` : ''}`}>
          <span>03</span>
          <strong>Leave Feedback</strong>
          <small>Tell Haven about your experience.</small>
        </Link>
        <Link to="/moments">
          <span>04</span>
          <strong>View Haven Moments</strong>
          <small>Find food for the occasion.</small>
        </Link>
        <Link to="/account">
          <span>05</span>
          <strong>Eligible Rewards</strong>
          <small>View rewards recorded for your profile.</small>
        </Link>
        <button type="button" onClick={() => void shareHaven()}>
          <span>06</span>
          <strong>Share Haven</strong>
          <small>Send Haven to someone you know.</small>
        </button>
      </section>
    </>
  )
}

function FeedbackPage() {
  const campaign = currentCampaignCode()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [feedback, setFeedback] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          feedback,
          campaign,
        }),
      })
      const result = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(result.error ?? 'Feedback could not be submitted.')
      }
      setNotice('Thank you. Your feedback was received by Haven.')
      setFeedback('')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Feedback could not be submitted.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHero
        kicker="Leave feedback"
        title="Tell Haven about your experience."
        description="Share useful feedback with Haven Kitchen Concept."
      />
      <section className="feedback-section">
        <form onSubmit={submit}>
          <label>
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          <label>
            Email (optional)
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            Feedback
            <textarea
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              required
            />
          </label>
          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? 'Sending…' : 'Send feedback'}
          </button>
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
        </form>
      </section>
    </>
  )
}

function TrackingPage() {
  const [reference, setReference] = useState(getLastOrderReference)
  const [trackingToken, setTrackingToken] = useState(() => {
    const lastOrderReference = getLastOrderReference()
    return lastOrderReference
      ? getOrderAccessToken(lastOrderReference)
      : ''
  })
  const [status, setStatus] = useState<{
    orderId: string
    statusLabel: string
    paymentStatus: string
    fulfillmentType: string
    statusHistory: Array<{
      status: string
      occurredAt: string
    }>
    riderTrackingUrl: string | null
  } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  return (
    <>
      <PageHero
        kicker="Order tracking"
        title="Track a Haven order."
        description="Enter an order reference to check the status of a supported order."
      />
      <section className="form-section">
        <form
          onSubmit={async (event) => {
            event.preventDefault()
            setLoading(true)
            setError('')
            setStatus(null)
            try {
              const accessToken =
                trackingToken.trim() || getOrderAccessToken(reference.trim())
              if (!accessToken) {
                throw new Error(
                  'Enter the private tracking code from your order confirmation.',
                )
              }
              const response = await fetch(
                `/api/orders/${encodeURIComponent(reference.trim())}`,
                { headers: { 'X-Haven-Order-Token': accessToken } },
              )
              const result = (await response.json()) as {
                error?: string
                orderId?: string
                statusLabel?: string
                paymentStatus?: string
                fulfillmentType?: string
                statusHistory?: Array<{
                  status: string
                  occurredAt: string
                }>
                riderTrackingUrl?: string | null
              }
              if (!response.ok || !result.orderId) {
                throw new Error(result.error ?? 'Order status was not found.')
              }
              setStatus({
                orderId: result.orderId,
                statusLabel: result.statusLabel ?? result.orderId,
                paymentStatus: result.paymentStatus ?? 'pending',
                fulfillmentType: result.fulfillmentType ?? 'pickup',
                statusHistory: result.statusHistory ?? [],
                riderTrackingUrl: result.riderTrackingUrl ?? null,
              })
            } catch (requestError: unknown) {
              setError(
                requestError instanceof Error
                  ? requestError.message
                  : 'Order status could not be loaded.',
              )
            } finally {
              setLoading(false)
            }
          }}
        >
          <label htmlFor="order-reference">Order reference</label>
          <input
            id="order-reference"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="e.g. HAV-12AB34CD56EF7890"
            required
          />
          <label htmlFor="order-tracking-code">Private tracking code</label>
          <input
            id="order-tracking-code"
            type="password"
            autoComplete="off"
            value={trackingToken}
            onChange={(event) => setTrackingToken(event.target.value)}
            placeholder="Use the code from your order confirmation"
          />
          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? 'Checking…' : 'Check order'}
          </button>
        </form>
        {error && <p className="form-result" role="alert">{error}</p>}
        {status && (
          <div className="tracking-result" role="status">
            <span className="section-kicker">Live Haven status</span>
            <h2>{status.statusLabel}</h2>
            <p>
              Payment: <strong>{status.paymentStatus}</strong> ·{' '}
              {status.fulfillmentType === 'delivery' ? 'Delivery' : 'Pickup'}
            </p>
            <ol>
              {status.statusHistory.map((entry) => (
                <li key={`${entry.status}-${entry.occurredAt}`}>
                  <strong>{entry.status.replaceAll('_', ' ')}</strong>
                  <small>{new Date(entry.occurredAt).toLocaleString()}</small>
                </li>
              ))}
            </ol>
            {status.riderTrackingUrl && (
              <a
                className="primary-button"
                href={status.riderTrackingUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open live rider tracking
              </a>
            )}
          </div>
        )}
      </section>
    </>
  )
}

function AccountPage({
  customer,
  menuItems,
  onSave,
  onReorder,
}: {
  customer: CustomerProfile
  menuItems: MenuItem[]
  onSave: (profile: CustomerProfile) => void
  onReorder: (itemIds: number[]) => void
}) {
  const [draft, setDraft] = useState<CustomerProfile>(() => ({
    ...customer,
    favoriteMealIds: readStored(favoritesKey, customer.favoriteMealIds),
  }))
  const [notice, setNotice] = useState('')
  const [retentionNotice, setRetentionNotice] = useState('')
  const [retentionLoading, setRetentionLoading] = useState(false)
  const [recommendedMeals, setRecommendedMeals] = useState<MenuItem[]>([])
  const [retentionProfileId] = useState(() => {
    const existing = readStored<string>('haven-retention-profile-id', '')
    if (existing) return existing
    const profileId = crypto.randomUUID()
    writeStored('haven-retention-profile-id', profileId)
    return profileId
  })
  const [orderStatuses, setOrderStatuses] = useState<
    Record<string, { statusLabel: string; paymentStatus: string }>
  >({})
  const favoriteMeals = menuItems.filter((item) =>
    draft.favoriteMealIds.includes(item.id),
  )

  useEffect(() => {
    const controller = new AbortController()
    Promise.all(
      draft.previousOrders.map(async (order) => {
        const accessToken = getOrderAccessToken(order.id)
        if (!accessToken) return null
        const response = await fetch(
          `/api/orders/${encodeURIComponent(order.id)}`,
          {
            headers: { 'X-Haven-Order-Token': accessToken },
            signal: controller.signal,
          },
        )
        if (!response.ok) return null
        const result = (await response.json()) as {
          orderId: string
          statusLabel: string
          paymentStatus: string
        }
        return result
      }),
    )
      .then((results) => {
        const nextStatuses: Record<
          string,
          { statusLabel: string; paymentStatus: string }
        > = {}
        results.forEach((result) => {
          if (result) {
            nextStatuses[result.orderId] = {
              statusLabel: result.statusLabel,
              paymentStatus: result.paymentStatus,
            }
          }
        })
        setOrderStatuses(nextStatuses)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
      })
    return () => controller.abort()
  }, [draft.previousOrders])

  function toggleFavorite(id: number) {
    setDraft((current) => ({
      ...current,
      favoriteMealIds: current.favoriteMealIds.includes(id)
        ? current.favoriteMealIds.filter((itemId) => itemId !== id)
        : [...current.favoriteMealIds, id],
    }))
  }

  async function saveRetentionConsent() {
    setRetentionLoading(true)
    setRetentionNotice('')
    try {
      const response = await fetch('/api/retention/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: retentionProfileId,
          recommendationConsent: draft.recommendationConsent,
          rewardsConsent: draft.rewardsConsent,
          favoriteMealIds: draft.favoriteMealIds,
          dietaryPreferences: draft.dietaryPreferences,
          allergens: draft.allergens,
          favoriteCombinations: draft.favoriteCombinations,
        }),
      })
      const result = (await response.json()) as {
        error?: string
        profile?: {
          recommendationConsent: boolean
          rewardsConsent: boolean
          rewards: Array<{ id: string; status: string }>
        }
      }
      if (!response.ok || !result.profile) {
        throw new Error(result.error ?? 'Consent preferences could not be saved.')
      }
      const nextDraft = {
        ...draft,
        recommendationConsent: result.profile.recommendationConsent,
        rewardsConsent: result.profile.rewardsConsent,
        rewards: result.profile.rewards.map((reward) => reward.id),
      }
      setDraft(nextDraft)
      onSave(nextDraft)
      writeStored(customerKey, nextDraft)

      if (result.profile.recommendationConsent) {
        const recommendationResponse = await fetch(
          `/api/retention/recommendations?profileId=${encodeURIComponent(
            retentionProfileId,
          )}`,
        )
        const recommendationResult = (await recommendationResponse.json()) as {
          error?: string
          recommendations?: {
            consentRequired: boolean
            meals: number[]
          }
        }
        if (!recommendationResponse.ok || !recommendationResult.recommendations) {
          throw new Error(
            recommendationResult.error ??
              'Recommendations could not be loaded.',
          )
        }
        setRecommendedMeals(
          menuItems.filter((item) =>
            recommendationResult.recommendations?.meals.includes(item.id),
          ),
        )
      } else {
        setRecommendedMeals([])
      }
      setRetentionNotice(
        result.profile.rewardsConsent
          ? 'Preferences and rewards participation saved.'
          : 'Preferences saved. No marketing messages will be sent.',
      )
    } catch (requestError: unknown) {
      setRetentionNotice(
        requestError instanceof Error
          ? requestError.message
          : 'Consent preferences could not be saved.',
      )
    } finally {
      setRetentionLoading(false)
    }
  }

  return (
    <>
      <PageHero
        kicker="Customer account"
        title="Your Haven profile."
        description="Optional preferences stay on this device in this frontend concept."
      />
      <section className="account-section">
        <div className="account-profile">
          <h2>{draft.name ? `Welcome back, ${draft.name}` : 'New to Haven?'}</h2>
          <p>
            Explore the menu without registering. Save preferences only when
            you choose to.
          </p>
          <label>
            Name
            <input
              value={draft.name}
              onChange={(event) =>
                setDraft((current) => ({ ...current, name: event.target.value }))
              }
            />
          </label>
          <label>
            Email
            <input
              type="email"
              value={draft.email}
              onChange={(event) =>
                setDraft((current) => ({ ...current, email: event.target.value }))
              }
            />
          </label>
          <label>
            Phone
            <input
              value={draft.phone}
              onChange={(event) =>
                setDraft((current) => ({ ...current, phone: event.target.value }))
              }
            />
          </label>
          <label>
            Saved delivery addresses
            <input
              value={draft.addresses.join(', ')}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  addresses: event.target.value
                    .split(',')
                    .map((item) => item.trim())
                    .filter(Boolean),
                }))
              }
              placeholder="Enter one or more addresses"
            />
          </label>
          <label>
            Preferred spice level
            <select
              value={draft.spiceLevel}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  spiceLevel: event.target.value as CustomerProfile['spiceLevel'],
                }))
              }
            >
              {['Not set', 'Mild', 'Medium', 'Hot'].map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
          <label>
            Dietary preferences
            <input
              value={draft.dietaryPreferences.join(', ')}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  dietaryPreferences: event.target.value
                    .split(',')
                    .map((item) => item.trim())
                    .filter(Boolean),
                }))
              }
              placeholder="e.g. Vegetarian"
            />
          </label>
          <label>
            Allergens to avoid
            <input
              value={draft.allergens.join(', ')}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  allergens: event.target.value
                    .split(',')
                    .map((item) => item.trim())
                    .filter(Boolean),
                }))
              }
              placeholder="e.g. Gluten, Milk"
            />
          </label>
          <label>
            Favorite combinations
            <input
              value={draft.favoriteCombinations.join(', ')}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  favoriteCombinations: event.target.value
                    .split(',')
                    .map((item) => item.trim())
                    .filter(Boolean),
                }))
              }
              placeholder="e.g. Jollof + plantain"
            />
          </label>
          <div className="consent-panel">
            <h2>Optional Haven personalization</h2>
            <p>
              Haven uses only explicit preferences for relevant recommendations.
              You can change or remove these choices at any time.
            </p>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={draft.recommendationConsent}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    recommendationConsent: event.target.checked,
                  }))
                }
              />
              Show relevant Haven recommendations and offers
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={draft.rewardsConsent}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    rewardsConsent: event.target.checked,
                  }))
                }
              />
              Join Haven rewards participation
            </label>
            <button
              type="button"
              onClick={() => void saveRetentionConsent()}
              disabled={retentionLoading}
            >
              {retentionLoading ? 'Saving…' : 'Save consent choices'}
            </button>
            {retentionNotice && <p role="status">{retentionNotice}</p>}
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              onSave(draft)
              writeStored(favoritesKey, draft.favoriteMealIds)
              setNotice('Preferences saved on this device.')
            }}
          >
            Save preferences
          </button>
          {notice && <p role="status">{notice}</p>}
          <button
            className="clear-preferences"
            type="button"
            onClick={() => {
              const cleared = { ...defaultCustomerProfile }
              setDraft(cleared)
              onSave(cleared)
              writeStored(favoritesKey, [])
              setNotice('Saved preferences removed from this device.')
            }}
          >
            Remove saved preferences
          </button>
        </div>

        <div className="account-favorites">
          <h2>Your Favorites</h2>
          {favoriteMeals.length === 0 ? (
            <p>Select favorite meals from the menu. No data is inferred.</p>
          ) : (
            favoriteMeals.map((item) => (
              <div key={item.id}>
                <Link to={`/menu/${item.slug}`}>{item.name}</Link>
                <button type="button" onClick={() => toggleFavorite(item.id)}>
                  Remove
                </button>
              </div>
            ))
          )}
          <h2>Recent orders</h2>
          {draft.previousOrders.length === 0 ? (
            <p>No supported order history is available yet.</p>
          ) : (
            draft.previousOrders.map((order) => (
              <div key={order.id}>
                <span>{order.id}</span>
                {orderStatuses[order.id] && (
                  <small>
                    {orderStatuses[order.id].statusLabel} ·{' '}
                    {orderStatuses[order.id].paymentStatus}
                  </small>
                )}
                <button type="button" onClick={() => onReorder(order.itemIds)}>
                  Reorder
                </button>
              </div>
            ))
          )}
          <h2>Eligible Haven rewards</h2>
          {draft.rewards.length === 0 ? (
            <p>No rewards are currently recorded for this profile.</p>
          ) : (
            draft.rewards.map((reward) => <p key={reward}>{reward}</p>)
          )}
          <h2>Eligible offers</h2>
          {draft.eligibleOffers.length === 0 ? (
            <p>No eligible offers are currently recorded.</p>
          ) : (
            draft.eligibleOffers.map((offer) => <p key={offer}>{offer}</p>)
          )}
          {draft.recommendationConsent && (
            <>
              <h2>Recommended for You</h2>
              {recommendedMeals.length === 0 ? (
                <p>
                  No recommendation is available from your explicit preferences.
                </p>
              ) : (
                recommendedMeals.map((item) => (
                  <Link to={`/menu/${item.slug}`} key={item.id}>
                    {item.name}
                  </Link>
                ))
              )}
            </>
          )}
        </div>
      </section>
    </>
  )
}

function LegalPage({
  type,
  policies,
}: {
  type: 'privacy' | 'terms' | 'delivery'
  policies: SitePolicies
}) {
  const copy = {
    privacy: {
      kicker: 'Privacy policy',
      title: 'Privacy and customer feedback.',
      sections: [
        ['Privacy', policies.privacy],
        ['Customer feedback', policies.feedback],
      ],
    },
    terms: {
      kicker: 'Ordering policies',
      title: 'Clear terms for a clear experience.',
      sections: [
        ['Ordering', policies.ordering],
        ['Cancellations', policies.cancellations],
        ['Refunds', policies.refunds],
      ],
    },
    delivery: {
      kicker: 'Delivery and pickup',
      title: 'Service information, published when verified.',
      sections: [
        ['Delivery and pickup', policies.delivery],
      ],
    },
  }[type]
  return (
    <>
      <PageHero
        kicker={copy.kicker}
        title={copy.title}
        description={
          policies.published
            ? 'The current Haven policies are listed below. Contact Haven if you need help with an order.'
            : 'This policy information is a working draft, not a substitute for final business or legal review.'
        }
      />
      {!policies.published && (
        <p className="policy-draft-notice" role="status">
          Draft policy · Please confirm details with Haven before relying on them.
        </p>
      )}
      <section className="legal-section">
        {copy.sections.map(([heading, text]) => (
          <article key={heading}>
            <h2>{heading}</h2>
            <p>{text}</p>
          </article>
        ))}
      </section>
    </>
  )
}

function OptionalServicePage({
  service,
  settings,
}: {
  service: 'promotions' | 'giftMeals' | 'reservations' | 'catering'
  settings: AdminSettings
}) {
  const enabled = settings.optionalServices[service]
  const labels = {
    promotions: ['Promotions', 'Current Haven offers'],
    giftMeals: ['Gift meals', 'Thoughtful meals for someone special'],
    reservations: ['Reservations', 'Plan a Haven occasion'],
    catering: ['Catering', 'Food for gatherings and teams'],
  }
  const [title, description] = labels[service]
  if (!enabled) {
    return (
      <PageHero
        kicker={title}
        title={
          service === 'reservations'
            ? 'Dine-in service has not been confirmed.'
            : 'This service is not currently enabled.'
        }
        description={
          service === 'reservations'
            ? 'Reservations and table ordering remain disabled until Haven confirms dine-in service and configures the required systems.'
            : 'Haven administrators can enable optional services from the dashboard.'
        }
      />
    )
  }
  if (service === 'reservations') {
    return (
      <>
        <PageHero
          kicker={title}
          title="Online reservations are not configured."
          description="Haven has enabled the dine-in setting, but online availability and table assignment are not available yet."
        />
        <section className="long-copy">
          <h2>Confirm arrangements with Haven</h2>
          <p>
            Please contact Haven directly before making plans. No reservation
            is confirmed through this website.
          </p>
          <Link className="primary-button" to="/contact">Contact Haven</Link>
        </section>
      </>
    )
  }
  return (
    <>
      <PageHero kicker={title} title={description} description="This optional service is enabled by the Haven administrator." />
      <section className="long-copy">
        <h2>Contact Haven</h2>
        <p>
          Ask about availability and confirm details with Haven before placing
          a request.
        </p>
        <Link className="primary-button" to="/contact">Contact Haven</Link>
      </section>
    </>
  )
}

type QrRecord = {
  id: string
  code: string
  label: string
  purpose: string
  destination: string
  campaignId: string
  placement: string
  tableId: string | null
  active: boolean
  stableUrl: string
}

type QrReport = {
  id: string
  code: string
  label: string
  campaignId: string
  placement: string
  active: boolean
  rawScans: number
  uniqueVisitors: number
  landingVisits: number
  menuViews: number
  addToCartEvents: number
  completedOrders: number
  identifiedCustomers: number
  attributedSalesKobo: number
}

function QrAdminPanel() {
  const [token, setToken] = useState('')
  const [codes, setCodes] = useState<QrRecord[]>([])
  const [report, setReport] = useState<QrReport[]>([])
  const [tableOrderingEnabled, setTableOrderingEnabled] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    label: '',
    purpose: 'Packaging',
    destination: '/packaging',
    campaignId: '',
    placement: '',
    tableId: '',
    active: true,
  })

  async function loadData() {
    setError('')
    setNotice('')
    try {
      const headers = { 'x-haven-admin-token': token }
      const [codesResponse, reportResponse, checkoutConfigResponse] = await Promise.all([
        fetch('/api/qr/admin/codes', { headers }),
        fetch('/api/qr/admin/report', { headers }),
        fetch('/api/checkout/config'),
      ])
      const codesResult = (await codesResponse.json()) as {
        error?: string
        codes?: QrRecord[]
      }
      const reportResult = (await reportResponse.json()) as {
        error?: string
        report?: QrReport[]
      }
      const checkoutConfig = (await checkoutConfigResponse.json()) as {
        tableEnabled?: boolean
      }
      if (
        !codesResponse.ok ||
        !reportResponse.ok ||
        !checkoutConfigResponse.ok
      ) {
        throw new Error(
          codesResult.error ??
            reportResult.error ??
            'QR administration settings could not be loaded.',
        )
      }
      setCodes(codesResult.codes ?? [])
      setReport(reportResult.report ?? [])
      setTableOrderingEnabled(checkoutConfig.tableEnabled === true)
      if (!checkoutConfig.tableEnabled) {
        setForm((current) =>
          current.purpose.toLowerCase() === 'table'
            ? { ...current, purpose: 'QR Menu', tableId: '' }
            : current,
        )
      }
      setNotice('QR campaigns loaded.')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'QR campaigns could not be loaded.',
      )
    }
  }

  async function createCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/qr/admin/codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-haven-admin-token': token,
        },
        body: JSON.stringify(form),
      })
      const result = (await response.json()) as {
        error?: string
        code?: QrRecord
      }
      if (!response.ok || !result.code) {
        throw new Error(result.error ?? 'QR code could not be created.')
      }
      setCodes((current) => [...current, result.code as QrRecord])
      setNotice(`QR code ${result.code.code} created.`)
      setForm((current) => ({ ...current, label: '', campaignId: '', tableId: '' }))
      await loadData()
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'QR code could not be created.',
      )
    }
  }

  async function updateCode(id: string, patch: Partial<QrRecord>) {
    setError('')
    try {
      const response = await fetch(`/api/qr/admin/codes/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-haven-admin-token': token,
        },
        body: JSON.stringify(patch),
      })
      const result = (await response.json()) as {
        error?: string
        code?: QrRecord
      }
      if (!response.ok || !result.code) {
        throw new Error(result.error ?? 'QR code could not be updated.')
      }
      setCodes((current) =>
        current.map((code) => (code.id === id ? result.code as QrRecord : code)),
      )
      setNotice('QR code updated.')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'QR code could not be updated.',
      )
    }
  }

  async function downloadQr(id: string, format: 'png' | 'svg') {
    setError('')
    try {
      const response = await fetch(
        `/api/qr/admin/codes/${id}/${format}`,
        { headers: { 'x-haven-admin-token': token } },
      )
      if (!response.ok) {
        const result = (await response.json()) as { error?: string }
        throw new Error(result.error ?? 'QR download failed.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${id}.${format}`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'QR download failed.',
      )
    }
  }

  async function printCard(id: string, label: string) {
    setError('')
    try {
      const response = await fetch(`/api/qr/admin/codes/${id}/svg`, {
        headers: { 'x-haven-admin-token': token },
      })
      if (!response.ok) throw new Error('Print card could not be generated.')
      const svg = await response.text()
      const printWindow = window.open('', '_blank')
      if (!printWindow) throw new Error('The print window was blocked.')
      const safeLabel = label.replace(/[&<>"']/g, (character) => {
        switch (character) {
          case '&':
            return '&amp;'
          case '<':
            return '&lt;'
          case '>':
            return '&gt;'
          case '"':
            return '&quot;'
          case "'":
            return '&#39;'
          default:
            return character
        }
      })
      const logoUrl = new URL('/haven-logo.svg', window.location.origin).href
      printWindow.document.write(`
        <!doctype html>
        <html><head><title>${safeLabel} — Haven QR card</title></head>
        <body style="font-family:Arial,sans-serif;text-align:center;padding:40px">
          <img src="${logoUrl}" alt="Haven Kitchen Concept" style="width:260px;height:auto">
          <div style="width:300px;margin:30px auto">${svg}</div>
          <h2>${safeLabel}</h2>
          <p>where Taste meet satisfaction</p>
          <script>window.onload=()=>window.print()</script>
        </body></html>
      `)
      printWindow.document.close()
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Print card could not be generated.',
      )
    }
  }

  return (
    <div className="admin-panel qr-admin-panel">
      <h2>QR management</h2>
      <p>
        Generate stable, managed redirects. The server validates destinations
        and keeps analytics separate from private order details.
      </p>
      {!tableOrderingEnabled && (
        <p className="service-disabled">
          Table QR ordering is disabled. The Table purpose is available only
          when the server has explicitly enabled dine-in table ordering.
        </p>
      )}
      <div className="qr-admin-access">
        <label>
          Server admin token
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
        </label>
        <button type="button" onClick={() => void loadData()}>
          Load QR campaigns
        </button>
      </div>

      <form className="qr-create-form" onSubmit={createCode}>
        <label>
          Label
          <input
            value={form.label}
            onChange={(event) =>
              setForm((current) => ({ ...current, label: event.target.value }))
            }
            required
          />
        </label>
        <label>
          Purpose
          <select
            value={form.purpose}
            onChange={(event) =>
              setForm((current) => ({ ...current, purpose: event.target.value }))
            }
          >
            <option>QR Menu</option>
            <option>Packaging</option>
            <option>Campaign</option>
            <option>Referral</option>
            <option>Loyalty</option>
            {tableOrderingEnabled && <option>Table</option>}
          </select>
        </label>
        <label>
          Destination
          <input
            value={form.destination}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                destination: event.target.value,
              }))
            }
            required
          />
        </label>
        <label>
          Campaign identifier
          <input
            value={form.campaignId}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                campaignId: event.target.value,
              }))
            }
            required
          />
        </label>
        <label>
          Placement
          <input
            value={form.placement}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                placement: event.target.value,
              }))
            }
            required
          />
        </label>
        <label>
          Table identifier
          <input
            value={form.tableId}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                tableId: event.target.value,
              }))
            }
            placeholder={
              tableOrderingEnabled
                ? 'Required for table QR'
                : 'Table QR is disabled'
            }
            disabled={!tableOrderingEnabled}
          />
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                active: event.target.checked,
              }))
            }
          />
          Active
        </label>
        <button className="primary-button" type="submit">
          Generate QR
        </button>
      </form>

      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {error && <p className="qr-admin-error" role="alert">{error}</p>}

      <div className="qr-code-list">
        {codes.map((code) => (
          <article key={code.id}>
            <div>
              <span>{code.purpose}</span>
              <h3>{code.label}</h3>
              <small>{code.campaignId} · {code.placement}</small>
              <a href={code.stableUrl} target="_blank" rel="noreferrer">
                {code.stableUrl}
              </a>
            </div>
            <label>
              Managed destination
              <input
                value={code.destination}
                onChange={(event) =>
                  setCodes((current) =>
                    current.map((candidate) =>
                      candidate.id === code.id
                        ? { ...candidate, destination: event.target.value }
                        : candidate,
                    ),
                  )
                }
                onBlur={() =>
                  void updateCode(code.id, { destination: code.destination })
                }
              />
            </label>
            <div className="qr-code-actions">
              <button
                type="button"
                onClick={() =>
                  void updateCode(code.id, { active: !code.active })
                }
              >
                {code.active ? 'Deactivate' : 'Activate'}
              </button>
              <button type="button" onClick={() => void downloadQr(code.id, 'png')}>
                PNG
              </button>
              <button type="button" onClick={() => void downloadQr(code.id, 'svg')}>
                SVG
              </button>
              <button type="button" onClick={() => void printCard(code.id, code.label)}>
                Print card
              </button>
            </div>
          </article>
        ))}
      </div>

      {report.length > 0 && (
        <div className="qr-report">
          <h3>QR analytics</h3>
          <div className="qr-report-grid">
            {report.map((item) => (
              <article key={item.id}>
                <strong>{item.label}</strong>
                <span>Raw scans: {item.rawScans}</span>
                <span>Unique visitors: {item.uniqueVisitors}</span>
                <span>Landing visits: {item.landingVisits}</span>
                <span>Menu views: {item.menuViews}</span>
                <span>Add-to-cart: {item.addToCartEvents}</span>
                <span>Completed orders: {item.completedOrders}</span>
                <span>Identified customers: {item.identifiedCustomers}</span>
                <span>
                  Attributed sales:{' '}
                  {formatNaira(item.attributedSalesKobo)}
                </span>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function AdminDashboard({
  brand,
  settings,
  menuItems,
  moments,
  policies,
  accessToken,
  onMetadataLoad,
  onPublish,
  onMenuPublish,
  onMomentsPublish,
}: {
  brand: BrandContent
  settings: AdminSettings
  menuItems: MenuItem[]
  moments: HavenMoment[]
  policies: SitePolicies
  accessToken: string
  onMetadataLoad: (metadata: Record<string, PageMetadata>) => void
  onPublish: (
    brand: BrandContent,
    settings: AdminSettings,
    menuItems: MenuItem[],
    moments: HavenMoment[],
    policies: SitePolicies,
    accessToken: string,
  ) => Promise<{
    site: {
      brand: BrandContent
      settings: AdminSettings
      policies: SitePolicies
    }
    menuItems: MenuItem[]
    moments: HavenMoment[]
  }>
  onMenuPublish: (items: MenuItem[]) => void
  onMomentsPublish: (moments: HavenMoment[]) => void
}) {
  const [draftBrand, setDraftBrand] = useState<BrandContent>(() =>
    readStored(draftBrandContentKey, brand),
  )
  const [draftSettings, setDraftSettings] = useState<AdminSettings>(() => {
    const stored = readStored(draftSettingsKey, settings)
    return { ...stored, deliveryZones: stored.deliveryZones ?? [] }
  })
  const [draftMenu, setDraftMenu] = useState<MenuItem[]>(() =>
    readStored(menuKey, menuItems),
  )
  const [draftMoments, setDraftMoments] = useState<HavenMoment[]>(() =>
    readStored(momentsKey, moments),
  )
  const [draftPolicies, setDraftPolicies] = useState<SitePolicies>(() =>
    readStored(draftPoliciesKey, policies),
  )
  const [contentReady, setContentReady] = useState(false)
  const [contentLoadError, setContentLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [publishError, setPublishError] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [uploadingMediaId, setUploadingMediaId] = useState<number | null>(null)
  const [mediaError, setMediaError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/admin/site', {
      headers: { 'x-haven-admin-token': accessToken },
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = (await response.json()) as {
          error?: string
          site?: {
            brand: BrandContent
            settings: AdminSettings
            policies: SitePolicies
            seo: Record<string, PageMetadata>
          }
          menuItems?: MenuItem[]
          moments?: HavenMoment[]
        }
        if (
          !response.ok ||
          !result.site ||
          !result.menuItems ||
          !result.moments
        ) {
          throw new Error(result.error ?? 'Protected Haven content could not be loaded.')
        }
        return result
      })
      .then((result) => {
        setDraftBrand(readStored(draftBrandContentKey, result.site!.brand))
        setDraftSettings(readStored(draftSettingsKey, result.site!.settings))
        setDraftMenu(readStored(menuKey, result.menuItems!))
        setDraftMoments(readStored(momentsKey, result.moments!))
        setDraftPolicies(
          readStored(draftPoliciesKey, result.site!.policies),
        )
        onMetadataLoad(result.site!.seo)
        setContentLoadError('')
        setContentReady(true)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setContentLoadError(
          error instanceof Error
            ? error.message
            : 'Protected Haven content could not be loaded.',
        )
      })
    return () => controller.abort()
  }, [accessToken, onMetadataLoad])

  function updateValue(id: string, field: 'title' | 'description', value: string) {
    setDraftBrand((current) => ({
      ...current,
      values: current.values.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    }))
  }

  function moveValue(index: number, direction: -1 | 1) {
    setDraftBrand((current) => {
      const values = [...current.values]
      const nextIndex = index + direction
      if (nextIndex < 0 || nextIndex >= values.length) return current
      ;[values[index], values[nextIndex]] = [values[nextIndex], values[index]]
      return { ...current, values }
    })
  }

  function updateMenuItem(id: number, patch: Partial<MenuItem>) {
    setDraftMenu((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    )
  }

  async function uploadMenuMedia(itemId: number, file: File) {
    setMediaError('')
    setUploadingMediaId(itemId)
    try {
      const form = new FormData()
      form.set('media', file)
      const response = await fetch('/api/admin/media', {
        method: 'POST',
        headers: { 'x-haven-admin-token': accessToken },
        body: form,
      })
      const result = (await response.json()) as {
        mediaUrl?: string
        error?: string
      }
      if (!response.ok || !result.mediaUrl) {
        throw new Error(result.error ?? 'Media could not be uploaded.')
      }
      updateMenuItem(itemId, { image: result.mediaUrl })
      setNotice('Media uploaded. Publish approved content to make it live.')
    } catch (error) {
      setMediaError(
        error instanceof Error ? error.message : 'Media could not be uploaded.',
      )
    } finally {
      setUploadingMediaId(null)
    }
  }

  function moveMenuItem(index: number, direction: -1 | 1) {
    setDraftMenu((current) => {
      const next = [...current]
      const target = index + direction
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  function addMenuItem() {
    setDraftMenu((current) => {
      const id = Math.max(0, ...current.map((item) => item.id)) + 1
      return [
        ...current,
        {
          id,
          slug: `new-meal-${id}`,
          name: 'New Haven meal',
          description: 'Add a clear description.',
          category: draftSettings.categories[0] || 'Popular',
          priceKobo: 0,
          available: true,
          image: '',
          featured: false,
          portion: 'Single portion',
          ingredients: [],
          allergens: [],
          dietary: [],
          preparationMinutes: null,
          popularity: 0,
          extras: [],
          modifiers: [],
          suggestedItemIds: [],
          bundle: false,
        },
      ]
    })
  }

  function updateExtra(itemId: number, extraId: string, patch: {
    name?: string
    priceKobo?: number
  }) {
    setDraftMenu((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              extras: item.extras.map((extra) =>
                extra.id === extraId ? { ...extra, ...patch } : extra,
              ),
            }
          : item,
      ),
    )
  }

  function updateModifier(itemId: number, modifierId: string, options: string) {
    setDraftMenu((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              modifiers: item.modifiers.map((modifier) =>
                modifier.id === modifierId
                  ? { ...modifier, options: options.split(',').map((option) => option.trim()).filter(Boolean) }
                  : modifier,
              ),
            }
          : item,
      ),
    )
  }

  function updateMoment(id: string, patch: Partial<HavenMoment>) {
    setDraftMoments((current) =>
      current.map((moment) =>
        moment.id === id ? { ...moment, ...patch } : moment,
      ),
    )
  }

  function moveMoment(index: number, direction: -1 | 1) {
    setDraftMoments((current) => {
      const next = [...current]
      const target = index + direction
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  function addMoment() {
    setDraftMoments((current) => [
      ...current,
      {
        id: `moment-${Date.now()}`,
        title: 'New Haven Moment',
        description: 'Describe this occasion.',
        active: false,
        itemIds: [],
        suggestedExtraIds: [],
        scheduledService: false,
      },
    ])
  }

  function saveDraft() {
    writeStored(draftBrandContentKey, draftBrand)
    writeStored(draftSettingsKey, draftSettings)
    writeStored(menuKey, draftMenu)
    writeStored(momentsKey, draftMoments)
    writeStored(draftPoliciesKey, draftPolicies)
    setNotice('Draft saved on this device.')
  }

  async function publish() {
    setPublishing(true)
    setPublishError('')
    setNotice('')
    try {
      const published = await onPublish(
        draftBrand,
        draftSettings,
        draftMenu,
        draftMoments,
        draftPolicies,
        accessToken,
      )
      writeStored(brandContentKey, published.site.brand)
      writeStored(settingsKey, published.site.settings)
      writeStored(menuKey, published.menuItems)
      writeStored(momentsKey, published.moments)
      writeStored(draftPoliciesKey, published.site.policies)
      setDraftBrand(published.site.brand)
      setDraftSettings(published.site.settings)
      setDraftMenu(published.menuItems)
      setDraftMoments(published.moments)
      setDraftPolicies(published.site.policies)
      onMenuPublish(published.menuItems)
      onMomentsPublish(published.moments)
      setNotice('Approved content published to Haven.')
    } catch (error) {
      setPublishError(
        error instanceof Error ? error.message : 'Content could not be published.',
      )
    } finally {
      setPublishing(false)
    }
  }

  if (!contentReady) {
    return (
      <section className="admin-section">
        <p role={contentLoadError ? 'alert' : 'status'}>
          {contentLoadError || 'Loading protected Haven content…'}
        </p>
      </section>
    )
  }

  return (
    <section className="admin-section">
      <div className="admin-heading">
        <div>
          <span className="section-kicker">Administration dashboard</span>
          <h1>Edit and approve Haven content.</h1>
          <p>
            Save drafts on this device, then publish them to the server using
            owner authorization.
          </p>
        </div>
        <div className="admin-actions">
          <button type="button" onClick={saveDraft}>Save draft</button>
          <button
            className="primary-button"
            type="button"
            onClick={() => void publish()}
            disabled={publishing}
          >
            {publishing ? 'Publishing…' : 'Publish approved'}
          </button>
        </div>
      </div>
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {publishError && <p className="admin-error" role="alert">{publishError}</p>}

      <div className="admin-panel">
        <h2>Mission and vision</h2>
        <label>
          Mission
          <textarea
            value={draftBrand.mission}
            onChange={(event) =>
              setDraftBrand((current) => ({ ...current, mission: event.target.value }))
            }
          />
        </label>
        <label>
          Vision
          <textarea
            value={draftBrand.vision}
            onChange={(event) =>
              setDraftBrand((current) => ({ ...current, vision: event.target.value }))
            }
          />
        </label>
      </div>

      <div className="admin-panel">
        <h2>Core values and display order</h2>
        {draftBrand.values.map((value, index) => (
          <div className="value-editor" key={value.id}>
            <div>
              <button type="button" onClick={() => moveValue(index, -1)}>↑</button>
              <button type="button" onClick={() => moveValue(index, 1)}>↓</button>
            </div>
            <label>
              Heading
              <input
                value={value.title}
                onChange={(event) => updateValue(value.id, 'title', event.target.value)}
              />
            </label>
            <label>
              Description
              <textarea
                value={value.description}
                onChange={(event) =>
                  updateValue(value.id, 'description', event.target.value)
                }
              />
            </label>
          </div>
        ))}
      </div>

      <div className="admin-panel">
        <h2>Menu categories</h2>
        <p>Categories are stored in the published settings.</p>
        {draftSettings.categories.map((category, index) => (
          <div className="category-editor" key={`${category}-${index}`}>
            <input
              value={category}
              onChange={(event) => {
                const next = [...draftSettings.categories]
                next[index] = event.target.value
                setDraftSettings((current) => ({ ...current, categories: next }))
              }}
            />
            <button
              type="button"
              onClick={() =>
                setDraftSettings((current) => {
                  const next = [...current.categories]
                  if (index === 0) return current
                  ;[next[index], next[index - 1]] = [next[index - 1], next[index]]
                  return { ...current, categories: next }
                })
              }
            >
              ↑
            </button>
            <button
              type="button"
              onClick={() =>
                setDraftSettings((current) => {
                  const next = [...current.categories]
                  if (index === next.length - 1) return current
                  ;[next[index], next[index + 1]] = [next[index + 1], next[index]]
                  return { ...current, categories: next }
                })
              }
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() =>
                setDraftSettings((current) => ({
                  ...current,
                  categories: current.categories.filter((_, itemIndex) => itemIndex !== index),
                }))
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setDraftSettings((current) => ({
              ...current,
              categories: [...current.categories, 'New category'],
            }))
          }
        >
          Add category
        </button>
      </div>

      <div className="admin-panel">
        <h2>Menu management</h2>
        <p>
          Prices are stored as integer kobo. A meal marked unavailable cannot be
          added to a new order.
        </p>
        <button type="button" onClick={addMenuItem}>Add menu item</button>
        {draftMenu.map((item, index) => (
          <article className="menu-editor" key={item.id}>
            <div className="menu-editor-heading">
              <strong>{item.name}</strong>
              <div>
                <button type="button" onClick={() => moveMenuItem(index, -1)}>↑</button>
                <button type="button" onClick={() => moveMenuItem(index, 1)}>↓</button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftMenu((current) =>
                      current.filter((candidate) => candidate.id !== item.id),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </div>
            <div className="menu-editor-grid">
              <label>
                Name
                <input
                  value={item.name}
                  onChange={(event) =>
                    updateMenuItem(item.id, { name: event.target.value })
                  }
                />
              </label>
              <label>
                URL slug
                <input
                  value={item.slug}
                  onChange={(event) =>
                    updateMenuItem(item.id, { slug: event.target.value })
                  }
                />
              </label>
              <label>
                Category
                <select
                  value={item.category}
                  onChange={(event) =>
                    updateMenuItem(item.id, { category: event.target.value })
                  }
                >
                  {draftSettings.categories.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </label>
              <label>
                Price in kobo
                <input
                  type="number"
                  min="0"
                  value={item.priceKobo}
                  onChange={(event) =>
                    updateMenuItem(item.id, {
                      priceKobo: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label>
                Portion
                <input
                  value={item.portion}
                  onChange={(event) =>
                    updateMenuItem(item.id, { portion: event.target.value })
                  }
                />
              </label>
              <label>
                Preparation minutes
                <input
                  type="number"
                  min="0"
                  value={item.preparationMinutes ?? ''}
                  onChange={(event) =>
                    updateMenuItem(item.id, {
                      preparationMinutes: event.target.value
                        ? Number(event.target.value)
                        : null,
                    })
                  }
                />
              </label>
              <label className="wide-field">
                Description
                <textarea
                  value={item.description}
                  onChange={(event) =>
                    updateMenuItem(item.id, { description: event.target.value })
                  }
                />
              </label>
              <label className="wide-field">
                Image or video URL
                <input
                  value={item.image}
                  onChange={(event) =>
                    updateMenuItem(item.id, { image: event.target.value })
                  }
                />
              </label>
              <label className="wide-field">
                Upload or replace image/video
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                  disabled={uploadingMediaId === item.id}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    void uploadMenuMedia(item.id, file)
                  }}
                />
                {uploadingMediaId === item.id && <small>Uploading media…</small>}
                {mediaError && <small role="alert">{mediaError}</small>}
              </label>
              <label>
                Ingredients (comma separated)
                <input
                  value={item.ingredients.join(', ')}
                  onChange={(event) =>
                    updateMenuItem(item.id, {
                      ingredients: event.target.value
                        .split(',')
                        .map((value) => value.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label>
                Allergens (comma separated)
                <input
                  value={item.allergens.join(', ')}
                  onChange={(event) =>
                    updateMenuItem(item.id, {
                      allergens: event.target.value
                        .split(',')
                        .map((value) => value.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label>
                Dietary information
                <input
                  value={item.dietary.join(', ')}
                  onChange={(event) =>
                    updateMenuItem(item.id, {
                      dietary: event.target.value
                        .split(',')
                        .map((value) => value.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label>
                Popularity score
                <input
                  type="number"
                  min="0"
                  value={item.popularity}
                  onChange={(event) =>
                    updateMenuItem(item.id, {
                      popularity: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={item.available}
                  onChange={(event) =>
                    updateMenuItem(item.id, { available: event.target.checked })
                  }
                />
                Available for new orders
              </label>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={Boolean(item.featured)}
                  onChange={(event) =>
                    updateMenuItem(item.id, { featured: event.target.checked })
                  }
                />
                Featured meal
              </label>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={Boolean(item.bundle)}
                  onChange={(event) =>
                    updateMenuItem(item.id, { bundle: event.target.checked })
                  }
                />
                Bundle
              </label>
            </div>

            <div className="editor-subsection">
              <h3>Extras</h3>
              {item.extras.map((extra) => (
                <div className="editor-row" key={extra.id}>
                  <input
                    value={extra.name}
                    onChange={(event) =>
                      updateExtra(item.id, extra.id, { name: event.target.value })
                    }
                  />
                  <input
                    type="number"
                    min="0"
                    value={extra.priceKobo}
                    onChange={(event) =>
                      updateExtra(item.id, extra.id, {
                        priceKobo: Number(event.target.value),
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateMenuItem(item.id, {
                        extras: item.extras.filter(
                          (candidate) => candidate.id !== extra.id,
                        ),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateMenuItem(item.id, {
                    extras: [
                      ...item.extras,
                      {
                        id: `extra-${Date.now()}`,
                        name: 'New extra',
                        priceKobo: 0,
                      },
                    ],
                  })
                }
              >
                Add extra
              </button>
            </div>

            <div className="editor-subsection">
              <h3>Modifiers</h3>
              {item.modifiers.map((modifier) => (
                <div className="editor-row" key={modifier.id}>
                  <input
                    value={modifier.name}
                    onChange={(event) =>
                      updateMenuItem(item.id, {
                        modifiers: item.modifiers.map((candidate) =>
                          candidate.id === modifier.id
                            ? { ...candidate, name: event.target.value }
                            : candidate,
                        ),
                      })
                    }
                  />
                  <input
                    value={modifier.options.join(', ')}
                    onChange={(event) =>
                      updateModifier(item.id, modifier.id, event.target.value)
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateMenuItem(item.id, {
                        modifiers: item.modifiers.filter(
                          (candidate) => candidate.id !== modifier.id,
                        ),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateMenuItem(item.id, {
                    modifiers: [
                      ...item.modifiers,
                      {
                        id: `modifier-${Date.now()}`,
                        name: 'New modifier',
                        options: ['Option 1'],
                      },
                    ],
                  })
                }
              >
                Add modifier
              </button>
            </div>

            <div className="editor-subsection">
              <h3>Suggested combinations</h3>
              {draftMenu.map((candidate) => (
                <label className="toggle-row" key={candidate.id}>
                  <input
                    type="checkbox"
                    checked={item.suggestedItemIds.includes(candidate.id)}
                    onChange={(event) =>
                      updateMenuItem(item.id, {
                        suggestedItemIds: event.target.checked
                          ? [...item.suggestedItemIds, candidate.id]
                          : item.suggestedItemIds.filter(
                              (id) => id !== candidate.id,
                            ),
                      })
                    }
                  />
                  {candidate.name}
                </label>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="admin-panel">
        <h2>Haven Moments management</h2>
        <p>Create, publish, reorder and deactivate occasion-based discovery.</p>
        <button type="button" onClick={addMoment}>Add Haven Moment</button>
        {draftMoments.map((moment, index) => (
          <article className="moment-editor" key={moment.id}>
            <div className="menu-editor-heading">
              <strong>{moment.title}</strong>
              <div>
                <button type="button" onClick={() => moveMoment(index, -1)}>↑</button>
                <button type="button" onClick={() => moveMoment(index, 1)}>↓</button>
              </div>
            </div>
            <label>
              Title
              <input
                value={moment.title}
                onChange={(event) =>
                  updateMoment(moment.id, { title: event.target.value })
                }
              />
            </label>
            <label>
              Description
              <textarea
                value={moment.description}
                onChange={(event) =>
                  updateMoment(moment.id, { description: event.target.value })
                }
              />
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={moment.active}
                onChange={(event) =>
                  updateMoment(moment.id, { active: event.target.checked })
                }
              />
              Published and active
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={moment.scheduledService}
                onChange={(event) =>
                  updateMoment(moment.id, {
                    scheduledService: event.target.checked,
                  })
                }
              />
              Supports scheduled pickup or delivery where available
            </label>
            <div className="editor-subsection">
              <h3>Curated meals</h3>
              {draftMenu.map((item) => (
                <label className="toggle-row" key={item.id}>
                  <input
                    type="checkbox"
                    checked={moment.itemIds.includes(item.id)}
                    onChange={(event) =>
                      updateMoment(moment.id, {
                        itemIds: event.target.checked
                          ? [...moment.itemIds, item.id]
                          : moment.itemIds.filter((id) => id !== item.id),
                      })
                    }
                  />
                  {item.name}
                </label>
              ))}
            </div>
            <div className="editor-subsection">
              <h3>Suggested extras</h3>
              {draftMenu.flatMap((item) => item.extras).map((extra) => (
                <label className="toggle-row" key={extra.id}>
                  <input
                    type="checkbox"
                    checked={moment.suggestedExtraIds.includes(extra.id)}
                    onChange={(event) =>
                      updateMoment(moment.id, {
                        suggestedExtraIds: event.target.checked
                          ? [...moment.suggestedExtraIds, extra.id]
                          : moment.suggestedExtraIds.filter(
                              (id) => id !== extra.id,
                            ),
                      })
                    }
                  />
                  {extra.name}
                </label>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="admin-panel">
        <h2>Optional services</h2>
        <p>Only enable services Haven currently offers.</p>
        <p>
          Reservations and table ordering stay disabled unless dine-in is
          confirmed in server configuration. Online reservation availability
          and table assignment are not implemented.
        </p>
        {Object.entries(draftSettings.optionalServices).map(([key, enabled]) => (
          <label className="toggle-row" key={key}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) =>
                setDraftSettings((current) => ({
                  ...current,
                  optionalServices: {
                    ...current.optionalServices,
                    [key]: event.target.checked,
                  },
                }))
              }
            />
            {key}
          </label>
        ))}
      </div>

      <div className="admin-panel">
        <h2>Delivery zones</h2>
        <p>
          Add only areas Haven has confirmed it serves. Fees are entered in
          naira; no city or service area is assumed. Delivery checkout remains
          disabled until at least one verified zone is active.
        </p>
        {draftSettings.deliveryZones.map((zone, index) => (
          <div className="delivery-zone-editor" key={zone.id}>
            <label>
              Service area
              <input
                value={zone.name}
                onChange={(event) =>
                  setDraftSettings((current) => ({
                    ...current,
                    deliveryZones: current.deliveryZones.map((entry, entryIndex) =>
                      entryIndex === index
                        ? { ...entry, name: event.target.value }
                        : entry,
                    ),
                  }))
                }
              />
            </label>
            <label>
              Delivery fee (NGN)
              <input
                type="number"
                min="0"
                step="0.01"
                value={(zone.feeKobo / 100).toFixed(2)}
                onChange={(event) => {
                  const amount = Number(event.target.value)
                  setDraftSettings((current) => ({
                    ...current,
                    deliveryZones: current.deliveryZones.map((entry, entryIndex) =>
                      entryIndex === index
                        ? {
                            ...entry,
                            feeKobo: Number.isFinite(amount)
                              ? Math.max(0, Math.round(amount * 100))
                              : 0,
                          }
                        : entry,
                    ),
                  }))
                }}
              />
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={zone.active}
                onChange={(event) =>
                  setDraftSettings((current) => ({
                    ...current,
                    deliveryZones: current.deliveryZones.map((entry, entryIndex) =>
                      entryIndex === index
                        ? { ...entry, active: event.target.checked }
                        : entry,
                    ),
                  }))
                }
              />
              Available at checkout
            </label>
            <button
              type="button"
              onClick={() =>
                setDraftSettings((current) => ({
                  ...current,
                  deliveryZones: current.deliveryZones.filter(
                    (entry) => entry.id !== zone.id,
                  ),
                }))
              }
            >
              Remove zone
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setDraftSettings((current) => ({
              ...current,
              deliveryZones: [
                ...current.deliveryZones,
                {
                  id: `zone-${crypto.randomUUID()}`,
                  name: '',
                  feeKobo: 0,
                  active: false,
                },
              ],
            }))
          }
        >
          Add delivery zone
        </button>
      </div>

      <div className="admin-panel">
        <h2>Verified contact information</h2>
        <p>Publish only contact details supplied and verified by Haven.</p>
        {(
          [
            ['email', 'Email'],
            ['phone', 'Phone'],
            ['address', 'Address'],
            ['hours', 'Opening hours'],
            ['serviceArea', 'Service area'],
            ['whatsapp', 'WhatsApp number (international format)'],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              value={draftSettings.contact[key]}
              onChange={(event) =>
                setDraftSettings((current) => ({
                  ...current,
                  contact: { ...current.contact, [key]: event.target.value },
                }))
              }
            />
          </label>
        ))}
        {Object.entries(draftSettings.socialLinks).map(([platform, url]) => (
          <label key={platform}>
            {platform} URL (HTTPS)
            <input
              type="url"
              value={url}
              onChange={(event) =>
                setDraftSettings((current) => ({
                  ...current,
                  socialLinks: {
                    ...current.socialLinks,
                    [platform]: event.target.value,
                  },
                }))
              }
            />
          </label>
        ))}
      </div>

      <div className="admin-panel">
        <h2>Customer policies</h2>
        <p>
          Keep the policies accurate. Publishing is blocked if a required
          section is empty; review legal and privacy requirements before
          marking them current.
        </p>
        {(
          [
            ['ordering', 'Ordering'],
            ['cancellations', 'Cancellations'],
            ['delivery', 'Delivery and pickup'],
            ['refunds', 'Refunds'],
            ['privacy', 'Privacy'],
            ['feedback', 'Customer feedback'],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <textarea
              value={draftPolicies[key]}
              onChange={(event) =>
                setDraftPolicies((current) => ({
                  ...current,
                  [key]: event.target.value,
                }))
              }
            />
          </label>
        ))}
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={draftPolicies.published}
            onChange={(event) =>
              setDraftPolicies((current) => ({
                ...current,
                published: event.target.checked,
              }))
            }
          />
          Publish as current customer policies
        </label>
        {!draftPolicies.published && (
          <p className="policy-draft-notice">
            These policies will be labeled as a draft on the public pages.
          </p>
        )}
      </div>
      <RewardsAdminPanel />
      <QrAdminPanel />
    </section>
  )
}

function CartDrawer({
  open,
  cart,
  menuItems,
  onClose,
  onAdd,
  onRemove,
}: {
  open: boolean
  cart: CartEntry[]
  menuItems: MenuItem[]
  onClose: () => void
  onAdd: CartAdd
  onRemove: (entry: CartEntry) => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const tableId = new URLSearchParams(location.search).get('table')
  const total = cart.reduce((sum, entry) => {
    const item = menuItems.find((meal) => meal.id === entry.id)
    const extraTotal = entry.extras.reduce((sumExtra, extraId) => {
      const extra = item?.extras.find((candidate) => candidate.id === extraId)
      return sumExtra + (extra?.priceKobo ?? 0)
    }, 0)
    return sum + ((item?.priceKobo ?? 0) + extraTotal) * entry.quantity
  }, 0)
  if (!open) return null
  return (
    <div className="cart-overlay" role="presentation" onClick={onClose}>
      <aside
        className="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Your Haven order"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cart-header">
          <div>
            <span>Your order</span>
            <h2>Haven basket</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close order">×</button>
        </div>
        {cart.length === 0 ? (
          <div className="empty-cart">
            <span>H</span>
            <h3>Your basket is ready</h3>
            <p>Add a Haven favourite and it will appear here.</p>
            <button type="button" onClick={() => { onClose(); navigate('/menu') }}>
              Browse menu
            </button>
          </div>
        ) : (
          <>
            <div className="cart-items">
              {cart.map((entry) => {
                const item = menuItems.find((meal) => meal.id === entry.id)
                if (!item) return null
                return (
                  <div className="cart-item" key={cartEntryKey(entry)}>
                    <MenuMedia source={item.image} alt="" />
                    <div>
                      <strong>{item.name}</strong>
                      <span>{formatNaira(item.priceKobo)}</span>
                      {entry.extras.length > 0 && (
                        <small>
                          Extras:{' '}
                          {entry.extras
                            .map(
                              (extraId) =>
                                item.extras.find(
                                  (extra) => extra.id === extraId,
                                )?.name,
                            )
                            .filter(Boolean)
                            .join(', ')}
                        </small>
                      )}
                      {Object.entries(entry.modifiers).length > 0 && (
                        <small>
                          {Object.entries(entry.modifiers)
                            .map(([modifierId, option]) => {
                              const modifier = item.modifiers.find(
                                (candidate) => candidate.id === modifierId,
                              )
                              return `${modifier?.name ?? modifierId}: ${option}`
                            })
                            .join(' · ')}
                        </small>
                      )}
                      <div>
                        <button type="button" onClick={() => onRemove(entry)}>−</button>
                        <b>{entry.quantity}</b>
                        <button
                          type="button"
                          onClick={() =>
                            onAdd(entry.id, entry.extras, entry.modifiers)
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="cart-summary">
              <div><span>Subtotal</span><strong>{formatNaira(total)}</strong></div>
              <button
                className="checkout-button"
                type="button"
                onClick={() => {
                  onClose()
                  navigate(
                    tableId
                      ? `/checkout?table=${encodeURIComponent(tableId)}`
                      : '/checkout',
                  )
                }}
              >
                Proceed to checkout
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}

function AppShell() {
  const [brand, setBrand] = useState<BrandContent>(() =>
    readStored(brandContentKey, defaultBrandContent),
  )
  const [settings, setSettings] = useState<AdminSettings>(() =>
    readStored(settingsKey, defaultSettings),
  )
  const [cart, setCart] = useState<CartEntry[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() =>
    readStored(menuKey, defaultMenuItems),
  )
  const [moments, setMoments] = useState<HavenMoment[]>(() =>
    readStored(momentsKey, defaultMoments),
  )
  const [policies, setPolicies] = useState<SitePolicies>(defaultSitePolicies)
  const [pageMetadata, setPageMetadata] = useState<Record<string, PageMetadata>>(
    () => defaultPageMetadata,
  )
  const [siteLoadError, setSiteLoadError] = useState('')
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)
  const [customer, setCustomer] = useState<CustomerProfile>(() =>
    readStored(customerKey, defaultCustomerProfile),
  )
  useEffect(() => {
    const updateOnlineStatus = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', updateOnlineStatus)
    window.addEventListener('offline', updateOnlineStatus)
    return () => {
      window.removeEventListener('online', updateOnlineStatus)
      window.removeEventListener('offline', updateOnlineStatus)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/site', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Published Haven content could not be loaded.')
        return (await response.json()) as {
          site: {
            brand: BrandContent
            settings: AdminSettings
            policies: Partial<SitePolicies>
            seo?: Record<string, PageMetadata>
          }
          menuItems: MenuItem[]
          moments: HavenMoment[]
        }
      })
      .then((published) => {
        setBrand(published.site.brand)
        setSettings(published.site.settings)
        setPolicies({ ...defaultSitePolicies, ...published.site.policies })
        setPageMetadata(published.site.seo ?? defaultPageMetadata)
        setMenuItems(published.menuItems)
        setMoments(published.moments)
        setSiteLoadError('')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setSiteLoadError(!navigator.onLine
          ? 'You are offline. Live menu availability and published business information may be out of date.'
          : error instanceof Error
            ? error.message
            : 'Published Haven content could not be loaded.')
      })
    return () => controller.abort()
  }, [])
  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart],
  )

  function addToCart(
    id: number,
    extras: string[] = [],
    modifiers: Record<string, string> = {},
  ) {
    const item = menuItems.find((candidate) => candidate.id === id)
    if (!item?.available) return
    trackAnalyticsEvent('add_to_cart', { itemId: id })
    trackQrEvent('add_to_cart')
    const entry: CartEntry = { id, quantity: 1, extras, modifiers }
    const key = cartEntryKey(entry)
    setCart((current) =>
      current.some((candidate) => cartEntryKey(candidate) === key)
        ? current.map((candidate) =>
            cartEntryKey(candidate) === key
              ? { ...candidate, quantity: candidate.quantity + 1 }
              : candidate,
          )
        : [...current, entry],
    )
  }

  function removeFromCart(target: CartEntry) {
    const key = cartEntryKey(target)
    setCart((current) =>
      current
        .map((entry) =>
          cartEntryKey(entry) === key
            ? { ...entry, quantity: entry.quantity - 1 }
            : entry,
        )
        .filter((entry) => entry.quantity > 0),
    )
  }

  async function publish(
    nextBrand: BrandContent,
    nextSettings: AdminSettings,
    nextMenuItems: MenuItem[],
    nextMoments: HavenMoment[],
    nextPolicies: SitePolicies,
    accessToken: string,
  ) {
    const response = await fetch('/api/admin/site', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-haven-admin-token': accessToken,
      },
      body: JSON.stringify({
        site: {
          brand: nextBrand,
          settings: nextSettings,
          seo: pageMetadata,
          policies: nextPolicies,
        },
        menuItems: nextMenuItems,
        moments: nextMoments,
      }),
    })
    const result = (await response.json()) as {
      error?: string
      site?: {
        brand: BrandContent
        settings: AdminSettings
        policies: SitePolicies
        seo: Record<string, PageMetadata>
      }
      menuItems?: MenuItem[]
      moments?: HavenMoment[]
    }
    if (
      !response.ok ||
      !result.site ||
      !result.menuItems ||
      !result.moments
    ) {
      throw new Error(result.error ?? 'Haven content could not be published.')
    }
    setBrand(result.site.brand)
    setSettings(result.site.settings)
    setPolicies(result.site.policies)
    setPageMetadata(result.site.seo)
    setMenuItems(result.menuItems)
    setMoments(result.moments)
    return {
      site: result.site,
      menuItems: result.menuItems,
      moments: result.moments,
    }
  }

  return (
    <div className="site-shell">
      <ScrollToTop />
      <DocumentSeo
        menuItems={menuItems}
        moments={moments}
        pageMetadata={pageMetadata}
      />
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Header cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
      {!isOnline && (
        <p className="offline-notice" role="status" aria-live="polite">
          You’re offline. Public content may be out of date; live availability,
          checkout and payment require a connection. No order is submitted offline.
        </p>
      )}
      <main id="main-content" tabIndex={-1}>
        {siteLoadError && (
          <p className="site-load-error" role="alert">{siteLoadError}</p>
        )}
        <Routes>
          <Route path="/" element={<Home brand={brand} settings={settings} menuItems={menuItems} moments={moments} onAdd={addToCart} />} />
          <Route path="/menu" element={<MenuPage settings={settings} menuItems={menuItems} onAdd={addToCart} />} />
          <Route path="/menu/category/:category" element={<MenuPage settings={settings} menuItems={menuItems} onAdd={addToCart} />} />
          <Route path="/menu/:slug" element={<FoodDetail menuItems={menuItems} onAdd={addToCart} />} />
          <Route path="/moments" element={<MomentsPage moments={moments} menuItems={menuItems} />} />
          <Route path="/moments/:slug" element={<MomentsPage moments={moments} menuItems={menuItems} />} />
          <Route path="/about" element={<BrandPage type="about" brand={brand} />} />
          <Route path="/mission" element={<BrandPage type="mission" brand={brand} />} />
          <Route path="/vision" element={<BrandPage type="vision" brand={brand} />} />
          <Route path="/values" element={<BrandPage type="values" brand={brand} />} />
          <Route path="/contact" element={<ContactPage settings={settings} policies={policies} />} />
          <Route path="/faq" element={<FAQPage />} />
          <Route path="/packaging" element={<PackagingLanding />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/gift-order" element={<GiftOrderPage menuItems={menuItems} />} />
          <Route path="/gift/:id" element={<GiftStatusPage />} />
          <Route path="/group-order" element={<GroupOrderPage menuItems={menuItems} />} />
          <Route path="/group/:id" element={<GroupOrderPage menuItems={menuItems} />} />
          <Route path="/rewards" element={<RewardsPage />} />
          <Route path="/track-order" element={<TrackingPage />} />
          <Route path="/account" element={
            <AccountPage
              customer={customer}
              menuItems={menuItems}
              onSave={(profile) => {
                setCustomer(profile)
                writeStored(customerKey, profile)
              }}
              onReorder={(itemIds) =>
                itemIds.forEach((itemId) => addToCart(itemId))
              }
            />
          } />
          <Route path="/privacy" element={<LegalPage type="privacy" policies={policies} />} />
          <Route path="/terms" element={<LegalPage type="terms" policies={policies} />} />
          <Route path="/delivery-pickup" element={<LegalPage type="delivery" policies={policies} />} />
          <Route path="/promotions" element={<OptionalServicePage service="promotions" settings={settings} />} />
          <Route path="/gift-meals" element={<OptionalServicePage service="giftMeals" settings={settings} />} />
          <Route path="/reservations" element={<OptionalServicePage service="reservations" settings={settings} />} />
          <Route path="/catering" element={<OptionalServicePage service="catering" settings={settings} />} />
          <Route
            path="/checkout"
            element={
              <CheckoutPage
                cart={cart}
                menuItems={menuItems}
                customer={customer}
                onClear={() => setCart([])}
                onOrderCreated={(order) => {
                  if (
                    customer.previousOrders.some(
                      (previous) => previous.id === order.orderId,
                    )
                  ) {
                    return
                  }
                  const nextCustomer: CustomerProfile = {
                    ...customer,
                    previousOrders: [
                      ...customer.previousOrders,
                      {
                        id: order.orderId,
                        itemIds: order.quote.items.map((item) => item.itemId),
                      },
                    ],
                  }
                  setCustomer(nextCustomer)
                  writeStored(customerKey, nextCustomer)
                }}
              />
            }
          />
          <Route
            path="/admin"
            element={
              <AdminOperationsDashboard
                renderContentModule={(_module, accessToken, isOwner) =>
                  isOwner ? (
                    <AdminDashboard
                      brand={brand}
                      settings={settings}
                      menuItems={menuItems}
                      moments={moments}
                      policies={policies}
                      accessToken={accessToken}
                      onMetadataLoad={setPageMetadata}
                      onPublish={publish}
                      onMenuPublish={setMenuItems}
                      onMomentsPublish={setMoments}
                    />
                  ) : (
                    <p className="admin-error" role="alert">
                      Publishing site content requires owner access.
                    </p>
                  )
                }
              />
            }
          />
          <Route path="/kitchen" element={<KitchenDisplay />} />
          <Route path="*" element={<PageHero kicker="404" title="This page was not found." description="Return to Haven to continue exploring." />} />
        </Routes>
      </main>
      <Footer settings={settings} />
      <CartDrawer
        open={cartOpen}
        cart={cart}
        menuItems={menuItems}
        onClose={() => setCartOpen(false)}
        onAdd={addToCart}
        onRemove={removeFromCart}
      />
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

export default App
