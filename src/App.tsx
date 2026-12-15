import { useMemo, useState } from 'react'
import './App.css'

type Category = 'Popular' | 'Rice' | 'Soups' | 'Small chops' | 'Desserts'

type MenuItem = {
  id: number
  name: string
  description: string
  category: Category
  price: number
  image: string
  badge?: string
}

type CartEntry = {
  id: number
  quantity: number
}

const menuItems: MenuItem[] = [
  {
    id: 1,
    name: 'Smoky party jollof',
    description: 'Long-grain rice, rich pepper sauce, herbs and your choice of protein.',
    category: 'Popular',
    price: 4800,
    image:
      'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=900&q=85',
    badge: 'Haven favourite',
  },
  {
    id: 2,
    name: 'Sunday rice table',
    description: 'Jollof, fried rice, plantain, salad and grilled chicken for sharing.',
    category: 'Rice',
    price: 12500,
    image:
      'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=900&q=85',
    badge: 'For sharing',
  },
  {
    id: 3,
    name: 'Egusi & pounded yam',
    description: 'A comforting bowl of egusi, tender meat and smooth pounded yam.',
    category: 'Soups',
    price: 6200,
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 4,
    name: 'Office lunch box',
    description: 'A balanced rice meal, grilled protein and a fresh seasonal side.',
    category: 'Popular',
    price: 5400,
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85',
    badge: 'Quick lunch',
  },
  {
    id: 5,
    name: 'Celebration small chops',
    description: 'A colourful selection of puff-puff, samosas and spring rolls.',
    category: 'Small chops',
    price: 8500,
    image:
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 6,
    name: 'Chocolate celebration slice',
    description: 'Deep chocolate sponge with silky ganache and a warm vanilla finish.',
    category: 'Desserts',
    price: 3900,
    image:
      'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=85',
  },
]

const categories: Category[] = ['Popular', 'Rice', 'Soups', 'Small chops', 'Desserts']
const currentYear = new Date().getFullYear()

const moments = [
  {
    title: 'Family table',
    description: 'Generous plates made for everyone to gather around.',
    icon: '01',
  },
  {
    title: 'Quick lunch',
    description: 'Comforting, well-balanced meals that keep your day moving.',
    icon: '02',
  },
  {
    title: 'A celebration',
    description: 'Colourful trays and familiar favourites for memorable occasions.',
    icon: '03',
  },
  {
    title: 'A thoughtful gift',
    description: 'A delicious way to send care, comfort and joy.',
    icon: '04',
  },
]

function formatNaira(amount: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount)
}

function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L20.5 7H6" />
      <circle cx="10" cy="20" r="1" />
      <circle cx="18" cy="20" r="1" />
    </svg>
  )
}

function App() {
  const [selectedCategory, setSelectedCategory] = useState<Category>('Popular')
  const [cart, setCart] = useState<CartEntry[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [orderNotice, setOrderNotice] = useState('')

  const filteredItems = menuItems.filter(
    (item) => item.category === selectedCategory,
  )

  const cartCount = useMemo(
    () => cart.reduce((total, entry) => total + entry.quantity, 0),
    [cart],
  )

  const cartTotal = useMemo(
    () =>
      cart.reduce((total, entry) => {
        const item = menuItems.find((menuItem) => menuItem.id === entry.id)
        return total + (item?.price ?? 0) * entry.quantity
      }, 0),
    [cart],
  )

  function addToCart(id: number) {
    setCart((current) =>
      current.some((entry) => entry.id === id)
        ? current.map((entry) =>
            entry.id === id
              ? { ...entry, quantity: entry.quantity + 1 }
              : entry,
          )
        : [...current, { id, quantity: 1 }],
    )
    setOrderNotice('')
  }

  function removeFromCart(id: number) {
    setCart((current) =>
      current
        .map((entry) =>
          entry.id === id
            ? { ...entry, quantity: entry.quantity - 1 }
            : entry,
        )
        .filter((entry) => entry.quantity > 0),
    )
  }

  function scrollToMenu() {
    document.querySelector('#menu')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div className="site-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Haven home">
          <span className="brand-mark">H</span>
          <span>
            <strong>Haven</strong>
            <small>Kitchen Concept</small>
          </span>
        </a>

        <button
          className="nav-toggle"
          type="button"
          aria-label="Toggle navigation"
          aria-expanded={navOpen}
          onClick={() => setNavOpen((open) => !open)}
        >
          <span />
          <span />
        </button>

        <nav className={navOpen ? 'nav-links nav-open' : 'nav-links'}>
          <a href="#moments" onClick={() => setNavOpen(false)}>
            Haven Moments
          </a>
          <a href="#menu" onClick={() => setNavOpen(false)}>
            Menu
          </a>
          <a href="#story" onClick={() => setNavOpen(false)}>
            Our story
          </a>
          <button
            className="header-order"
            type="button"
            onClick={() => {
              setNavOpen(false)
              setCartOpen(true)
            }}
          >
            <CartIcon />
            Order
            {cartCount > 0 && <span>{cartCount}</span>}
          </button>
        </nav>
      </header>

      <main id="top">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow">
              <span />
              Food made for real moments
            </div>
            <h1>
              Where every meal feels <em>like coming home.</em>
            </h1>
            <p className="hero-lede">
              Discover comforting Nigerian favourites, thoughtful new flavours
              and meals prepared for whatever your day calls for.
            </p>
            <p className="tagline">“where Taste meet satisfaction”</p>
            <div className="hero-actions">
              <button className="primary-button" type="button" onClick={scrollToMenu}>
                Explore the menu <span>→</span>
              </button>
              <a className="text-link" href="#moments">
                Find your Haven Moment
              </a>
            </div>
            <div className="hero-promise">
              <span>Freshly prepared</span>
              <span>Made with care</span>
              <span>Nigerian soul</span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-image-wrap">
              <img
                src="https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=1200&q=90"
                alt="A colourful table of freshly prepared Nigerian-inspired dishes"
              />
            </div>
            <div className="floating-note note-one">
              <span className="note-icon">✦</span>
              <div>
                <strong>Made for your moment</strong>
                <small>From quick lunches to family tables</small>
              </div>
            </div>
            <div className="floating-note note-two">
              <span className="note-number">01</span>
              <div>
                <strong>Haven Moments</strong>
                <small>Personalised food discovery</small>
              </div>
            </div>
          </div>
        </section>

        <section className="moments-section" id="moments">
          <div className="section-heading">
            <div>
              <span className="section-kicker">Haven Moments</span>
              <h2>What are you gathering for?</h2>
            </div>
            <p>
              Good food is more than a meal. Tell us the moment, and we’ll help
              you find what feels right.
            </p>
          </div>

          <div className="moments-grid">
            {moments.map((moment) => (
              <button
                className="moment-card"
                type="button"
                key={moment.title}
                onClick={scrollToMenu}
              >
                <span className="moment-icon">{moment.icon}</span>
                <span className="moment-arrow">↗</span>
                <strong>{moment.title}</strong>
                <small>{moment.description}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="menu-section" id="menu">
          <div className="section-heading menu-heading">
            <div>
              <span className="section-kicker">The Haven menu</span>
              <h2>Choose what calls to you.</h2>
            </div>
            <p>
              Familiar favourites and thoughtful plates, prepared fresh and
              ready for your next moment.
            </p>
          </div>

          <div className="category-tabs" role="tablist" aria-label="Menu categories">
            {categories.map((category) => (
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === category}
                className={selectedCategory === category ? 'active' : ''}
                key={category}
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>

          <div className="menu-grid">
            {filteredItems.map((item) => (
              <article className="menu-card" key={item.id}>
                <div className="menu-card-image">
                  <img src={item.image} alt={item.name} loading="lazy" />
                  {item.badge && <span>{item.badge}</span>}
                </div>
                <div className="menu-card-copy">
                  <div>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                  </div>
                  <div className="menu-card-footer">
                    <strong>{formatNaira(item.price)}</strong>
                    <button type="button" onClick={() => addToCart(item.id)}>
                      Add to order <span>+</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="story-section" id="story">
          <div className="story-visual">
            <img
              src="https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1200&q=85"
              alt="A cook carefully preparing food in a warm kitchen"
              loading="lazy"
            />
            <span>Made with care, every day.</span>
          </div>
          <div className="story-copy">
            <span className="section-kicker">Our story</span>
            <h2>Technology should make hospitality feel more human.</h2>
            <p>
              Haven Kitchen Concept brings the warmth of a trusted kitchen to
              every screen. Our digital experience helps you discover meals,
              understand your options and return for the moments that matter.
            </p>
            <div className="story-values">
              <div>
                <strong>Quality</strong>
                <span>Thoughtful ingredients and consistent preparation.</span>
              </div>
              <div>
                <strong>Connection</strong>
                <span>Personal discovery that feels warm, not complicated.</span>
              </div>
              <div>
                <strong>Convenience</strong>
                <span>Simple ordering designed for the way you live.</span>
              </div>
            </div>
          </div>
        </section>

        <section className="cta-section">
          <span className="section-kicker">The next moment is yours</span>
          <h2>Let’s make it delicious.</h2>
          <p>
            Explore the menu, find your Haven Moment and start your next meal
            with confidence.
          </p>
          <button className="primary-button light" type="button" onClick={scrollToMenu}>
            Explore the menu <span>→</span>
          </button>
        </section>
      </main>

      <footer>
        <div className="footer-brand">
          <a className="brand footer-logo" href="#top">
            <span className="brand-mark">H</span>
            <span>
              <strong>Haven</strong>
              <small>Kitchen Concept</small>
            </span>
          </a>
          <p>“where Taste meet satisfaction”</p>
        </div>
        <div className="footer-links">
          <a href="#moments">Haven Moments</a>
          <a href="#menu">Menu</a>
          <a href="#story">Our story</a>
        </div>
        <div className="footer-note">
          <strong>Haven Kitchen Concept</strong>
          <span>Serving Nigeria with warmth, quality and convenience.</span>
          <small>© {currentYear} Haven. Built for memorable meals.</small>
        </div>
      </footer>

      {cartOpen && (
        <div className="cart-overlay" role="presentation" onClick={() => setCartOpen(false)}>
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
              <button type="button" aria-label="Close order" onClick={() => setCartOpen(false)}>
                ×
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="empty-cart">
                <span>H</span>
                <h3>Your basket is ready</h3>
                <p>Add a Haven favourite and it will appear here.</p>
                <button
                  type="button"
                  onClick={() => {
                    setCartOpen(false)
                    scrollToMenu()
                  }}
                >
                  Browse the menu
                </button>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cart.map((entry) => {
                    const item = menuItems.find((menuItem) => menuItem.id === entry.id)
                    if (!item) return null
                    return (
                      <div className="cart-item" key={item.id}>
                        <img src={item.image} alt="" />
                        <div>
                          <strong>{item.name}</strong>
                          <span>{formatNaira(item.price)}</span>
                          <div className="quantity-control">
                            <button
                              type="button"
                              aria-label={`Remove one ${item.name}`}
                              onClick={() => removeFromCart(item.id)}
                            >
                              −
                            </button>
                            <span>{entry.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Add one ${item.name}`}
                              onClick={() => addToCart(item.id)}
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
                  <div>
                    <span>Subtotal</span>
                    <strong>{formatNaira(cartTotal)}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setOrderNotice(
                        'Checkout is the next milestone. Your basket is saved for this visit.',
                      )
                    }
                  >
                    Continue to checkout
                  </button>
                  {orderNotice && <p role="status">{orderNotice}</p>}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

export default App
