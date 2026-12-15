import { useEffect, useMemo, useState } from 'react'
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
} from './content'
import {
  brandContentKey,
  defaultBrandContent,
  defaultSettings,
  draftBrandContentKey,
  draftSettingsKey,
  readStored,
  settingsKey,
  writeStored,
} from './content'
import './App.css'

type MenuItem = {
  id: number
  slug: string
  name: string
  description: string
  category: string
  price: number
  availability: string
  image: string
  featured?: boolean
}

type CartEntry = {
  id: number
  quantity: number
}

const menuItems: MenuItem[] = [
  {
    id: 1,
    slug: 'smoky-party-jollof',
    name: 'Smoky party jollof',
    description:
      'Long-grain rice, rich pepper sauce, herbs and your choice of protein.',
    category: 'Rice',
    price: 4800,
    availability: 'Available',
    image:
      'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=1000&q=85',
    featured: true,
  },
  {
    id: 2,
    slug: 'sunday-rice-table',
    name: 'Sunday rice table',
    description:
      'Jollof, fried rice, plantain, salad and grilled chicken for sharing.',
    category: 'Rice',
    price: 12500,
    availability: 'Available',
    image:
      'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=1000&q=85',
    featured: true,
  },
  {
    id: 3,
    slug: 'egusi-pounded-yam',
    name: 'Egusi & pounded yam',
    description:
      'A comforting bowl of egusi, tender meat and smooth pounded yam.',
    category: 'Soups',
    price: 6200,
    availability: 'Available',
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85',
    featured: true,
  },
  {
    id: 4,
    slug: 'office-lunch-box',
    name: 'Office lunch box',
    description:
      'A balanced rice meal, grilled protein and a fresh seasonal side.',
    category: 'Popular',
    price: 5400,
    availability: 'Available',
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85',
  },
  {
    id: 5,
    slug: 'celebration-small-chops',
    name: 'Celebration small chops',
    description:
      'A colourful selection of puff-puff, samosas and spring rolls.',
    category: 'Small chops',
    price: 8500,
    availability: 'Available',
    image:
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=1000&q=85',
  },
  {
    id: 6,
    slug: 'chocolate-celebration-slice',
    name: 'Chocolate celebration slice',
    description:
      'Deep chocolate sponge with silky ganache and a warm vanilla finish.',
    category: 'Desserts',
    price: 3900,
    availability: 'Available',
    image:
      'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1000&q=85',
  },
]

const currentYear = new Date().getFullYear()

const moments = [
  {
    title: 'Family table',
    description: 'Generous plates made for everyone to gather around.',
  },
  {
    title: 'Quick lunch',
    description: 'Comforting, well-balanced meals that keep your day moving.',
  },
  {
    title: 'A celebration',
    description: 'Colourful trays and familiar favourites for memorable occasions.',
  },
  {
    title: 'A thoughtful gift',
    description: 'A delicious way to send care, comfort and joy.',
  },
]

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

function formatNaira(amount: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount)
}

function ScrollToTop() {
  const location = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname])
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

  return (
    <header className="site-header">
      <Link className="brand" to="/" aria-label="Haven home">
        <span className="brand-mark">H</span>
        <span>
          <strong>Haven</strong>
          <small>Kitchen Concept</small>
        </span>
      </Link>
      <button
        className="nav-toggle"
        type="button"
        aria-label="Toggle navigation"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span />
        <span />
      </button>
      <nav className={open ? 'nav-links nav-open' : 'nav-links'}>
        <NavLink to="/menu" onClick={() => setOpen(false)}>Menu</NavLink>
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
  return (
    <footer>
      <div>
        <Link className="brand footer-logo" to="/">
          <span className="brand-mark">H</span>
          <span>
            <strong>Haven</strong>
            <small>Kitchen Concept</small>
          </span>
        </Link>
        <p className="footer-tagline">“where Taste meet satisfaction”</p>
      </div>
      <div className="footer-links">
        <Link to="/menu">Menu</Link>
        <Link to="/moments">Haven Moments</Link>
        <Link to="/about">About Haven</Link>
        <Link to="/faq">FAQ</Link>
        <Link to="/track-order">Track order</Link>
      </div>
      <div className="footer-contact">
        <strong>Haven Kitchen Concept</strong>
        <span>{contact.serviceArea || 'Nigeria'}</span>
        {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
        {contact.phone && <a href={`tel:${contact.phone}`}>{contact.phone}</a>}
        {!contact.email && !contact.phone && (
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
  onAdd,
}: {
  brand: BrandContent
  settings: AdminSettings
  onAdd: (id: number) => void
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
                <img src={item.image} alt={item.name} />
              </Link>
              <div>
                <span className="availability">{item.availability}</span>
                <h3>
                  <Link to={`/menu/${item.slug}`}>{item.name}</Link>
                </h3>
                <p>{item.description}</p>
                <div className="meal-card-footer">
                  <strong>{formatNaira(item.price)}</strong>
                  <button type="button" onClick={() => onAdd(item.id)}>
                    Add +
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
          {moments.map((moment, index) => (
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
              <img src={item.image} alt="" />
              <span>
                <strong>{item.name}</strong>
                <small>{formatNaira(item.price)}</small>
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
  onAdd,
}: {
  settings: AdminSettings
  onAdd: (id: number) => void
}) {
  const [category, setCategory] = useState('All')
  const visible = category === 'All'
    ? menuItems
    : menuItems.filter((item) => item.category === category)
  return (
    <>
      <PageHero
        kicker="The Haven menu"
        title="Choose what calls to you."
        description="Familiar favourites and thoughtful plates, prepared fresh for your next moment."
      />
      <section className="content-section">
        <div className="category-tabs">
          {['All', ...settings.categories].map((item) => (
            <button
              type="button"
              className={category === item ? 'active' : ''}
              key={item}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="meal-grid">
          {visible.map((item) => (
            <article className="meal-card" key={item.id}>
              <Link to={`/menu/${item.slug}`}>
                <img src={item.image} alt={item.name} />
              </Link>
              <div>
                <span className="availability">{item.availability}</span>
                <h3>
                  <Link to={`/menu/${item.slug}`}>{item.name}</Link>
                </h3>
                <p>{item.description}</p>
                <div className="meal-card-footer">
                  <strong>{formatNaira(item.price)}</strong>
                  <button type="button" onClick={() => onAdd(item.id)}>
                    Add +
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

function FoodDetail({ onAdd }: { onAdd: (id: number) => void }) {
  const { slug } = useParams()
  const item = menuItems.find((meal) => meal.slug === slug)
  if (!item) {
    return <PageHero kicker="Menu" title="Meal not found" description="This meal is not on the current menu." />
  }
  return (
    <section className="detail-section">
      <div>
        <img src={item.image} alt={item.name} />
      </div>
      <div>
        <span className="section-kicker">{item.category}</span>
        <h1>{item.name}</h1>
        <p>{item.description}</p>
        <div className="detail-meta">
          <strong>{formatNaira(item.price)}</strong>
          <span>{item.availability}</span>
        </div>
        <button className="primary-button" type="button" onClick={() => onAdd(item.id)}>
          Add to order +
        </button>
      </div>
    </section>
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

function MomentsPage() {
  return (
    <>
      <PageHero
        kicker="Haven Moments"
        title="Find food for the moment."
        description="Tell us what your day looks like and discover a meal that fits."
      />
      <section className="moments-page-grid">
        {moments.map((moment, index) => (
          <Link to="/menu" key={moment.title}>
            <span>0{index + 1}</span>
            <h2>{moment.title}</h2>
            <p>{moment.description}</p>
            <strong>Explore menu →</strong>
          </Link>
        ))}
      </section>
    </>
  )
}

function ContactPage({ settings }: { settings: AdminSettings }) {
  const contact = settings.contact
  return (
    <>
      <PageHero
        kicker="Contact Haven"
        title="Let’s stay connected."
        description="Use verified details published by Haven Kitchen Concept."
      />
      <section className="contact-grid">
        <div>
          <h2>Business information</h2>
          <dl>
            <dt>Service area</dt>
            <dd>{contact.serviceArea || 'Not yet published'}</dd>
            <dt>Email</dt>
            <dd>{contact.email || 'Pending verification'}</dd>
            <dt>Phone</dt>
            <dd>{contact.phone || 'Pending verification'}</dd>
            <dt>Address</dt>
            <dd>{contact.address || 'Not yet published'}</dd>
            <dt>Opening hours</dt>
            <dd>{contact.hours || 'Not yet published'}</dd>
          </dl>
        </div>
        <div className="contact-note">
          <span>H</span>
          <h2>Verified information only</h2>
          <p>
            Haven does not publish unverified contact details, addresses or
            opening hours.
          </p>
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

function TrackingPage() {
  const [reference, setReference] = useState('')
  const [submitted, setSubmitted] = useState(false)
  return (
    <>
      <PageHero
        kicker="Order tracking"
        title="Track a Haven order."
        description="Enter an order reference to check the status of a supported order."
      />
      <section className="form-section">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            setSubmitted(true)
          }}
        >
          <label htmlFor="order-reference">Order reference</label>
          <input
            id="order-reference"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="e.g. HAV-000001"
            required
          />
          <button className="primary-button" type="submit">
            Check order
          </button>
        </form>
        {submitted && (
          <p className="form-result" role="status">
            No live order was found for “{reference}” in this frontend concept.
            Live status requires a connected ordering service.
          </p>
        )}
      </section>
    </>
  )
}

function AccountPage() {
  return (
    <>
      <PageHero
        kicker="Customer account"
        title="Your Haven order history."
        description="A future customer account will show saved details and supported past orders."
      />
      <section className="account-section">
        <div>
          <h2>Account access is not yet connected</h2>
          <p>
            This concept does not claim live customer authentication or order
            history. Connect a secure account service before enabling it.
          </p>
        </div>
      </section>
    </>
  )
}

function LegalPage({ type }: { type: 'privacy' | 'terms' | 'delivery' }) {
  const copy = {
    privacy: {
      kicker: 'Privacy policy',
      title: 'Privacy, explained clearly.',
      description:
        'This draft describes the privacy principles for the Haven frontend.',
      sections: [
        ['Data minimisation', 'Haven should collect only information needed for a stated purpose.'],
        ['Customer control', 'Customers should be able to request access, correction or deletion where applicable.'],
        ['Policy approval', 'The final policy must be reviewed for Nigerian privacy requirements before launch.'],
      ],
    },
    terms: {
      kicker: 'Terms and conditions',
      title: 'Clear terms for a clear experience.',
      description:
        'These draft terms should be reviewed by the business owner before launch.',
      sections: [
        ['Orders', 'A live order is accepted only when the connected ordering service confirms it.'],
        ['Prices and availability', 'Published prices and availability can change until an order is confirmed.'],
        ['Business review', 'Final terms require legal review before they are used commercially.'],
      ],
    },
    delivery: {
      kicker: 'Delivery and pickup',
      title: 'Service information, published when verified.',
      description:
        'Haven does not invent delivery areas, fees or pickup details.',
      sections: [
        ['Delivery', 'Delivery areas, fees and timing will appear only when verified.'],
        ['Pickup', 'Pickup locations and hours will appear only when confirmed by the business.'],
        ['Service area', 'The initial market is Nigeria.'],
      ],
    },
  }[type]
  return (
    <>
      <PageHero kicker={copy.kicker} title={copy.title} description={copy.description} />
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
        title="This service is not currently enabled."
        description="Haven administrators can enable optional services from the dashboard."
      />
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

function AdminDashboard({
  brand,
  settings,
  onPublish,
}: {
  brand: BrandContent
  settings: AdminSettings
  onPublish: (brand: BrandContent, settings: AdminSettings) => void
}) {
  const [draftBrand, setDraftBrand] = useState<BrandContent>(() =>
    readStored(draftBrandContentKey, brand),
  )
  const [draftSettings, setDraftSettings] = useState<AdminSettings>(() =>
    readStored(draftSettingsKey, settings),
  )
  const [notice, setNotice] = useState('')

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

  function saveDraft() {
    writeStored(draftBrandContentKey, draftBrand)
    writeStored(draftSettingsKey, draftSettings)
    setNotice('Draft saved on this device.')
  }

  function publish() {
    writeStored(brandContentKey, draftBrand)
    writeStored(settingsKey, draftSettings)
    onPublish(draftBrand, draftSettings)
    setNotice('Approved content published.')
  }

  return (
    <section className="admin-section">
      <div className="admin-heading">
        <div>
          <span className="section-kicker">Administration dashboard</span>
          <h1>Edit and approve Haven content.</h1>
          <p>
            Draft changes on this device, then publish only when approved.
            Production access should be protected by authenticated administration.
          </p>
        </div>
        <div className="admin-actions">
          <button type="button" onClick={saveDraft}>Save draft</button>
          <button className="primary-button" type="button" onClick={publish}>
            Publish approved
          </button>
        </div>
      </div>
      {notice && <p className="admin-notice" role="status">{notice}</p>}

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
        <h2>Optional services</h2>
        <p>Only enable services Haven currently offers.</p>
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
        <h2>Verified contact information</h2>
        {(
          [
            ['email', 'Email'],
            ['phone', 'Phone'],
            ['address', 'Address'],
            ['hours', 'Opening hours'],
            ['serviceArea', 'Service area'],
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
      </div>
    </section>
  )
}

function CartDrawer({
  open,
  cart,
  onClose,
  onAdd,
  onRemove,
}: {
  open: boolean
  cart: CartEntry[]
  onClose: () => void
  onAdd: (id: number) => void
  onRemove: (id: number) => void
}) {
  const navigate = useNavigate()
  const total = cart.reduce((sum, entry) => {
    const item = menuItems.find((meal) => meal.id === entry.id)
    return sum + (item?.price ?? 0) * entry.quantity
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
                  <div className="cart-item" key={entry.id}>
                    <img src={item.image} alt="" />
                    <div>
                      <strong>{item.name}</strong>
                      <span>{formatNaira(item.price)}</span>
                      <div>
                        <button type="button" onClick={() => onRemove(entry.id)}>−</button>
                        <b>{entry.quantity}</b>
                        <button type="button" onClick={() => onAdd(entry.id)}>+</button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="cart-summary">
              <div><span>Subtotal</span><strong>{formatNaira(total)}</strong></div>
              <p>
                Checkout is not connected in this frontend milestone. No payment
                or order has been submitted.
              </p>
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
  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart],
  )

  function addToCart(id: number) {
    setCart((current) =>
      current.some((entry) => entry.id === id)
        ? current.map((entry) =>
            entry.id === id ? { ...entry, quantity: entry.quantity + 1 } : entry,
          )
        : [...current, { id, quantity: 1 }],
    )
  }

  function removeFromCart(id: number) {
    setCart((current) =>
      current
        .map((entry) =>
          entry.id === id ? { ...entry, quantity: entry.quantity - 1 } : entry,
        )
        .filter((entry) => entry.quantity > 0),
    )
  }

  function publish(nextBrand: BrandContent, nextSettings: AdminSettings) {
    setBrand(nextBrand)
    setSettings(nextSettings)
  }

  return (
    <div className="site-shell">
      <ScrollToTop />
      <Header cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
      <main>
        <Routes>
          <Route path="/" element={<Home brand={brand} settings={settings} onAdd={addToCart} />} />
          <Route path="/menu" element={<MenuPage settings={settings} onAdd={addToCart} />} />
          <Route path="/menu/:slug" element={<FoodDetail onAdd={addToCart} />} />
          <Route path="/moments" element={<MomentsPage />} />
          <Route path="/about" element={<BrandPage type="about" brand={brand} />} />
          <Route path="/mission" element={<BrandPage type="mission" brand={brand} />} />
          <Route path="/vision" element={<BrandPage type="vision" brand={brand} />} />
          <Route path="/values" element={<BrandPage type="values" brand={brand} />} />
          <Route path="/contact" element={<ContactPage settings={settings} />} />
          <Route path="/faq" element={<FAQPage />} />
          <Route path="/track-order" element={<TrackingPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/privacy" element={<LegalPage type="privacy" />} />
          <Route path="/terms" element={<LegalPage type="terms" />} />
          <Route path="/delivery-pickup" element={<LegalPage type="delivery" />} />
          <Route path="/promotions" element={<OptionalServicePage service="promotions" settings={settings} />} />
          <Route path="/gift-meals" element={<OptionalServicePage service="giftMeals" settings={settings} />} />
          <Route path="/reservations" element={<OptionalServicePage service="reservations" settings={settings} />} />
          <Route path="/catering" element={<OptionalServicePage service="catering" settings={settings} />} />
          <Route path="/admin" element={<AdminDashboard brand={brand} settings={settings} onPublish={publish} />} />
          <Route path="*" element={<PageHero kicker="404" title="This page was not found." description="Return to Haven to continue exploring." />} />
        </Routes>
      </main>
      <Footer settings={settings} />
      <CartDrawer
        open={cartOpen}
        cart={cart}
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
