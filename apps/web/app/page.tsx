type MenuItem = {
  id: number
  slug: string
  name: string
  description: string
  category: string
  price_kobo: number
  image_url: string
  available: boolean
}

type MenuResult = {
  items: MenuItem[]
  unavailable: boolean
}

export const dynamic = 'force-dynamic'

function isMenuItem(value: unknown): value is MenuItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'number' &&
    typeof item.slug === 'string' &&
    typeof item.name === 'string' &&
    typeof item.description === 'string' &&
    typeof item.category === 'string' &&
    typeof item.price_kobo === 'number' &&
    typeof item.image_url === 'string' &&
    typeof item.available === 'boolean'
  )
}

function formatNaira(priceKobo: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(priceKobo / 100)
}

async function loadMenu(): Promise<MenuResult> {
  const apiUrl = (process.env.DJANGO_API_URL ?? 'http://127.0.0.1:8000')
    .replace(/\/$/, '')
  try {
    const response = await fetch(`${apiUrl}/api/v1/menu/`, { cache: 'no-store' })
    if (!response.ok) {
      console.error(`Django menu API returned HTTP ${response.status}`)
      return { items: [], unavailable: true }
    }
    const data: unknown = await response.json()
    if (!Array.isArray(data) || !data.every(isMenuItem)) {
      console.error('Django menu API returned an invalid menu response')
      return { items: [], unavailable: true }
    }
    const items = data
    return { items, unavailable: false }
  } catch (error) {
    console.error('Unable to load the menu from the Django API', error)
    return { items: [], unavailable: true }
  }
}

export default async function HomePage() {
  const { items, unavailable } = await loadMenu()

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Haven Kitchen Concept home">
          <img src="/haven-logo.svg" alt="Haven Kitchen Concept" width="205" height="58" />
        </a>
        <nav aria-label="Main navigation">
          <a href="#menu">Menu</a>
        </nav>
      </header>
      <main id="main-content">
        <section className="intro" aria-labelledby="page-title">
          <p className="eyebrow">Haven Kitchen Concept</p>
          <h1 id="page-title">Made for your next moment.</h1>
          <p>Explore current meals and prices from Haven’s menu.</p>
        </section>
        <section id="menu" className="menu-section" aria-labelledby="menu-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">The menu</p>
              <h2 id="menu-title">Choose what calls to you.</h2>
            </div>
          </div>
          {unavailable && (
            <p className="api-status" role="status">
              The menu service is not available yet. Start the Django API and
              import the approved catalog to show live menu data.
            </p>
          )}
          {!unavailable && items.length === 0 && (
            <p className="api-status" role="status">
              No menu items have been published.
            </p>
          )}
          {items.length > 0 && (
            <ul className="menu-grid">
              {items.map((item) => (
                <li className="menu-card" key={item.id}>
                  {item.image_url && (
                    <img
                      className="meal-image"
                      src={item.image_url}
                      alt={item.name}
                      loading="lazy"
                    />
                  )}
                  <div className="meal-copy">
                    <p className="category">{item.category}</p>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                    <div className="meal-footer">
                      <strong>{formatNaira(item.price_kobo)}</strong>
                      <span>{item.available ? 'Available' : 'Unavailable'}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <footer>
        <p>Haven Kitchen Concept · Nigerian Naira (NGN)</p>
      </footer>
    </>
  )
}
