import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function escapeAttribute(value) {
  return escapeHtml(value)
}

function normalizedPhone(value) {
  const digits = value.replace(/\D/g, '')
  return digits.startsWith('0') && digits.length === 11
    ? `234${digits.slice(1)}`
    : digits
}

function socialLinkText(platform, url) {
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

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function formatNaira(priceKobo) {
  return `₦${(priceKobo / 100).toLocaleString('en-NG', {
    maximumFractionDigits: 0,
  })}`
}

function publicUrl(origin, pathname) {
  const url = new URL(pathname, origin)
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/$/, '') || origin
}

function breadcrumbJsonLd(origin, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: publicUrl(origin, item.path),
    })),
  }
}

function restaurantJsonLd(origin, contact = {}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: 'Haven Kitchen Concept',
    alternateName: 'Haven',
    slogan: 'where Taste meet satisfaction',
    url: publicUrl(origin, '/'),
    servesCuisine: ['Nigerian', 'Contemporary Nigerian'],
    hasMenu: publicUrl(origin, '/menu'),
    ...(contact.serviceArea ? { areaServed: contact.serviceArea } : {}),
    ...(contact.phone ? { telephone: contact.phone } : {}),
    ...(contact.email ? { email: contact.email } : {}),
    ...(contact.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: contact.address,
          },
        }
      : {}),
  }
}

function pageDefinitions(catalog, moments, site = {}) {
  const categories = [...new Set(catalog.map((item) => item.category))]
  const categoryPages = categories.map((category) => ({
    path: `/menu/category/${slugify(category)}`,
    title: `${category} Menu | Haven Kitchen Concept`,
    description:
      `Explore Haven's ${category.toLowerCase()} menu, available meals, prices and ordering information.`,
    heading: `${category} at Haven`,
    intro:
      `Discover ${category.toLowerCase()} meals from Haven Kitchen Concept.`,
    category,
  }))
  const itemPages = catalog.map((item) => ({
    path: `/menu/${item.slug}`,
    title: `${item.name} | Haven Kitchen Concept`,
    description: item.description,
    heading: item.name,
    intro: item.description,
    item,
  }))
  const momentPages = moments.map((moment) => ({
    path: `/moments/${moment.slug}`,
    title: `${moment.title} | Haven Moments`,
    description: moment.description,
    heading: moment.title,
    intro: moment.description,
    moment,
  }))

  const pages = {
    '/': {
      path: '/',
      title: 'Haven Kitchen Concept | where Taste meet satisfaction',
      description:
        'Discover delicious meals, explore the Haven menu and enjoy convenient food experiences made with you in mind.',
      heading: 'Haven Kitchen Concept',
      intro:
        'Discover delicious meals, explore our menu and enjoy a convenient food experience made with you in mind.',
    },
    '/menu': {
      path: '/menu',
      title: 'Haven Menu | Nigerian Meals and Food Ordering',
      description:
        'Browse Haven Kitchen Concept meals, prices, availability and useful menu information.',
      heading: 'The Haven menu',
      intro:
        'Explore Haven meals without registering. Availability and prices are shown before ordering.',
    },
    '/moments': {
      path: '/moments',
      title: 'Haven Moments | Meals for Every Occasion',
      description:
        'Discover Haven meals for family meals, quick lunches, celebrations, office orders and thoughtful gifts.',
      heading: 'Find food for the moment',
      intro:
        'Haven Moments helps you discover meals by occasion rather than only by category.',
    },
    '/about': {
      path: '/about',
      title: 'About Haven Kitchen Concept',
      description:
        'Learn about Haven Kitchen Concept, its warm hospitality and its approach to convenient food experiences.',
      heading: 'About Haven Kitchen Concept',
      intro:
        'Haven brings thoughtful food, clear discovery and genuine hospitality together.',
    },
    '/mission': {
      path: '/mission',
      title: 'Our Mission | Haven Kitchen Concept',
      description:
        'Read the Haven Kitchen Concept mission for quality meals and thoughtful customer service.',
      heading: 'Our Mission',
      intro:
        'Our mission is to serve delicious, quality meals with thoughtful service, creating satisfying food experiences that make every customer feel valued.',
    },
    '/vision': {
      path: '/vision',
      title: 'Our Vision | Haven Kitchen Concept',
      description:
        'Read the Haven Kitchen Concept vision for a trusted, memorable Nigerian food brand.',
      heading: 'Our Vision',
      intro:
        'Our vision is to build Haven Kitchen Concept into a trusted and memorable food brand known for quality, satisfaction, hospitality and meaningful connections.',
    },
    '/values': {
      path: '/values',
      title: 'Our Core Values | Haven Kitchen Concept',
      description:
        'Explore Haven Kitchen Concept core values: quality, satisfaction, hospitality, consistency, integrity, innovation and community.',
      heading: 'Our Core Values',
      intro:
        'The principles behind every Haven experience.',
    },
    '/contact': {
      path: '/contact',
      title: 'Contact Haven Kitchen Concept',
      description:
        'Contact Haven Kitchen Concept using only verified business details published by the business.',
      heading: 'Contact Haven Kitchen Concept',
      intro:
        'Use verified contact details and service information published by Haven.',
    },
    '/faq': {
      path: '/faq',
      title: 'Haven FAQ | Ordering and Menu Information',
      description:
        'Read frequently asked questions about the Haven menu, ordering experience and current service information.',
      heading: 'Frequently asked questions',
      intro:
        'Helpful answers about the current Haven experience.',
    },
    '/privacy': {
      path: '/privacy',
      title: 'Privacy Policy | Haven Kitchen Concept',
      description:
        'Read the Haven Kitchen Concept privacy policy draft and data principles.',
      heading: 'Privacy Policy',
      intro:
        'This draft describes the privacy principles for the Haven frontend.',
    },
    '/terms': {
      path: '/terms',
      title: 'Terms and Conditions | Haven Kitchen Concept',
      description:
        'Read the Haven Kitchen Concept terms and conditions draft.',
      heading: 'Terms and Conditions',
      intro:
        'These draft terms should be reviewed before commercial launch.',
    },
    '/delivery-pickup': {
      path: '/delivery-pickup',
      title: 'Delivery and Pickup Information | Haven Kitchen Concept',
      description:
        'Read verified delivery and pickup information published by Haven Kitchen Concept.',
      heading: 'Delivery and Pickup Information',
      intro:
        'Haven publishes delivery and pickup details only when verified.',
    },
    ...Object.fromEntries(categoryPages.map((page) => [page.path, page])),
    ...Object.fromEntries(itemPages.map((page) => [page.path, page])),
    ...Object.fromEntries(momentPages.map((page) => [page.path, page])),
  }
  const brand = site.brand ?? {}
  if (brand.story) pages['/about'].intro = brand.story
  if (brand.mission) pages['/mission'].intro = brand.mission
  if (brand.vision) pages['/vision'].intro = brand.vision
  if (Array.isArray(brand.values)) {
    pages['/values'].intro = brand.values
      .map((value) => value.title)
      .filter(Boolean)
      .join(', ')
  }
  const policies = site.policies
  if (policies?.published) {
    pages['/privacy'].intro = policies.privacy
    pages['/terms'].intro = policies.ordering
    pages['/delivery-pickup'].intro = policies.delivery
  }
  for (const [path, metadata] of Object.entries(site.seo ?? {})) {
    if (!pages[path] || !metadata) continue
    pages[path] = {
      ...pages[path],
      title: metadata.title || pages[path].title,
      description: metadata.description || pages[path].description,
    }
  }
  return pages
}

function renderBreadcrumbs(origin, path, page) {
  const items = [{ name: 'Haven', path: '/' }]
  if (path !== '/') {
    if (path.startsWith('/menu')) {
      items.push({ name: 'Menu', path: '/menu' })
    } else if (path.startsWith('/moments')) {
      items.push({ name: 'Haven Moments', path: '/moments' })
    }
    items.push({ name: page.heading, path })
  }
  return {
    html:
      '<nav aria-label="Breadcrumb"><ol>' +
      items
        .map(
          (item, index) =>
            `<li${index === items.length - 1 ? ' aria-current="page"' : ''}>` +
            `<a href="${escapeAttribute(publicUrl(origin, item.path))}">${escapeHtml(item.name)}</a>` +
            '</li>',
        )
        .join('') +
      '</ol></nav>',
    jsonLd: breadcrumbJsonLd(origin, items),
  }
}

function renderMenuItem(item) {
  return `
    <article>
      <h2><a href="/menu/${escapeAttribute(item.slug)}">${escapeHtml(item.name)}</a></h2>
      <p>${escapeHtml(item.description)}</p>
      <p><strong>${formatNaira(item.priceKobo)}</strong> · ${item.available ? 'Available' : 'Unavailable'}</p>
      <img src="${escapeAttribute(item.image)}" alt="${escapeAttribute(item.name)}" width="640" height="420" loading="lazy" decoding="async">
    </article>
  `
}

function renderPublicContent(origin, path, page, catalog, moments, site) {
  const breadcrumb = renderBreadcrumbs(origin, path, page)
  let body = ''

  if (page.category) {
    body = catalog
      .filter((item) => item.category === page.category)
      .map(renderMenuItem)
      .join('')
  } else if (page.item) {
    const item = page.item
    body = `
      <section>
        <p>${escapeHtml(item.description)}</p>
        <p><strong>${formatNaira(item.priceKobo)}</strong> · ${item.available ? 'Available' : 'Unavailable'}</p>
        <p>Portion: ${escapeHtml(item.portion)}</p>
        <p>Preparation estimate: ${item.preparationMinutes ? `${item.preparationMinutes} minutes` : 'Ask Haven'}</p>
        <h2>Ingredients</h2>
        <p>${escapeHtml(item.ingredients.join(', ') || 'Not yet published.')}</p>
        <h2>Allergens</h2>
        <p>${escapeHtml(item.allergens.join(', ') || 'No allergens recorded.')}</p>
        <h2>Dietary information</h2>
        <p>${escapeHtml(item.dietary.join(', ') || 'Not specified.')}</p>
        <img src="${escapeAttribute(item.image)}" alt="${escapeAttribute(item.name)}" width="640" height="420" loading="eager" decoding="async">
      </section>
    `
  } else if (page.moment) {
    const curated = catalog.filter((item) =>
      page.moment.itemIds.includes(item.id),
    )
    body = curated.map(renderMenuItem).join('')
  } else if (path === '/menu') {
    body = catalog.map(renderMenuItem).join('')
  } else if (path === '/moments') {
    body = moments
      .map(
        (moment) =>
          `<article><h2><a href="/moments/${escapeAttribute(moment.slug)}">${escapeHtml(moment.title)}</a></h2><p>${escapeHtml(moment.description)}</p></article>`,
      )
      .join('')
  } else if (path === '/about' && site.brand?.story) {
    body = `<section><p>${escapeHtml(site.brand.story)}</p></section>`
  } else if (path === '/values' && Array.isArray(site.brand?.values)) {
    body = site.brand.values
      .map(
        (value) =>
          `<section><h2>${escapeHtml(value.title)}</h2><p>${escapeHtml(value.description)}</p></section>`,
      )
      .join('')
  } else if (
    site.policies?.published &&
    ['/privacy', '/terms', '/delivery-pickup'].includes(path)
  ) {
    const policySections = {
      '/privacy': [
        ['Privacy', site.policies.privacy],
        ['Customer feedback', site.policies.feedback],
      ],
      '/terms': [
        ['Ordering', site.policies.ordering],
        ['Cancellations', site.policies.cancellations],
        ['Refunds', site.policies.refunds],
      ],
      '/delivery-pickup': [
        ['Delivery and pickup', site.policies.delivery],
      ],
    }[path]
    body = policySections
      .map(
        ([heading, text]) =>
          `<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(text)}</p></section>`,
      )
      .join('')
  } else if (path === '/contact') {
    const contact = site.settings?.contact ?? {}
    const whatsappNumber = (contact.whatsapp ?? '').replace(/\D/g, '')
    const whatsappDisplayNumber =
      normalizedPhone(contact.phone ?? '') === normalizedPhone(whatsappNumber)
        ? contact.phone
        : contact.whatsapp
    const showTelephone =
      contact.phone &&
      (!whatsappNumber ||
        normalizedPhone(contact.phone) !== normalizedPhone(whatsappNumber))
    const fields = [
      [
        'Telephone',
        showTelephone
          ? `<a href="tel:${escapeAttribute(contact.phone)}">${escapeHtml(contact.phone)}</a>`
          : '',
      ],
      [
        'Email',
        contact.email
          ? `<a href="mailto:${escapeAttribute(contact.email)}">${escapeHtml(contact.email)}</a>`
          : '',
      ],
      ['Address', contact.address],
      ['Service area', contact.serviceArea],
      ['Opening hours', contact.hours],
    ].filter(([, value]) => value)
    const socialLinks = Object.entries(site.settings?.socialLinks ?? {})
      .filter(([, url]) => url)
      .map(
        ([platform, url]) =>
          `<a href="${escapeAttribute(url)}" rel="noreferrer">${escapeHtml(socialLinkText(platform, url))}</a>`,
      )
    body = fields.length
      ? `<dl>${fields.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${value.startsWith('<a ') ? value : escapeHtml(value)}</dd>`).join('')}</dl>`
      : '<p>Verified business contact details have not yet been published.</p>'
    if (whatsappNumber.length >= 7) {
      body += `<p><a href="https://wa.me/${escapeAttribute(whatsappNumber)}">WhatsApp: ${escapeHtml(whatsappDisplayNumber)}</a></p>`
    }
    if (socialLinks.length > 0) {
      body += `<nav aria-label="Haven social media">${socialLinks.join(' · ')}</nav>`
    }
  } else if (path === '/') {
    body = `
      <section>
        <h2>Featured meals</h2>
        ${catalog.filter((item) => item.featured).map(renderMenuItem).join('')}
      </section>
      <section>
        <h2>Explore the menu</h2>
        <p><a href="/menu">Browse all Haven meals</a></p>
      </section>
    `
  } else if (path === '/values') {
    body = `
      <section>
        <h2>Quality</h2><p>Meals prepared with care and attention to quality.</p>
        <h2>Satisfaction</h2><p>Customer experiences that are satisfying and worthwhile.</p>
        <h2>Hospitality</h2><p>Warmth, respect and genuine care.</p>
        <h2>Consistency</h2><p>Reliable food quality and service.</p>
        <h2>Integrity</h2><p>Honest communication and responsible operations.</p>
        <h2>Innovation</h2><p>Continuous improvement in how Haven prepares, serves and connects.</p>
        <h2>Community</h2><p>Food that brings people together and contributes positively.</p>
      </section>
    `
  } else if (path === '/faq') {
    body = `
      <section>
        <h2>How do I place an order?</h2>
        <p>Explore the menu and add a meal to your basket. Checkout availability depends on configured services.</p>
        <h2>Where does Haven currently serve?</h2>
        <p>The initial market is Nigeria. Exact delivery and pickup areas are published only when verified.</p>
      </section>
    `
  }

  const jsonLd = [
    restaurantJsonLd(origin, site.settings?.contact),
    breadcrumb.jsonLd,
  ]
  if (page.item) {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'MenuItem',
      name: page.item.name,
      description: page.item.description,
      image: page.item.image,
      offers: {
        '@type': 'Offer',
        priceCurrency: 'NGN',
        price: (page.item.priceKobo / 100).toFixed(2),
        availability: page.item.available
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      },
    })
  }
  return {
    html: `
      ${breadcrumb.html}
      <main id="seo-content">
        <h1>${escapeHtml(page.heading)}</h1>
        <p>${escapeHtml(page.intro)}</p>
        ${body}
      </main>
    `,
    jsonLd,
  }
}

function injectSeoHtml({
  template,
  origin,
  path,
  page,
  catalog,
  moments,
  verification,
  analyticsId,
  site,
}) {
  const canonical = publicUrl(origin, path)
  const socialImage = publicUrl(origin, '/og-image.svg')
  const content = renderPublicContent(origin, path, page, catalog, moments, site)
  const structuredData = content.jsonLd
    .map((data) => JSON.stringify(data))
    .join(',')
  const verificationTag = verification
    ? `<meta name="google-site-verification" content="${escapeAttribute(verification)}">`
    : ''
  const analyticsTag = analyticsId
    ? `
      <script async src="https://www.googletagmanager.com/gtag/js?id=${escapeAttribute(analyticsId)}"></script>
      <script>
        window.dataLayer=window.dataLayer||[];
        function gtag(){dataLayer.push(arguments);}
        gtag('js',new Date());
        gtag('config','${escapeAttribute(analyticsId)}',{anonymize_ip:true});
      </script>
    `
    : ''
  const seoTags = `
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeAttribute(page.description)}">
    <link rel="canonical" href="${escapeAttribute(canonical)}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${escapeAttribute(page.title)}">
    <meta property="og:description" content="${escapeAttribute(page.description)}">
    <meta property="og:url" content="${escapeAttribute(canonical)}">
    <meta property="og:image" content="${escapeAttribute(socialImage)}">
    <meta property="og:site_name" content="Haven Kitchen Concept">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeAttribute(page.title)}">
    <meta name="twitter:description" content="${escapeAttribute(page.description)}">
    <meta name="twitter:image" content="${escapeAttribute(socialImage)}">
    ${verificationTag}
    ${analyticsTag}
    <script type="application/ld+json">[${structuredData}]</script>
  `

  let html = template
    .replace(/<title>[^<]*<\/title>/i, '')
    .replace(/<meta\s+name="description"[^>]*>/i, '')
    .replace(/<meta\s+property="og:[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i, '')
    .replace('</head>', `${seoTags}</head>`)
    .replace(
      '<div id="root"></div>',
      `<div id="root">${content.html}</div>`,
    )
  return html
}

export function createSeoModule({
  root,
  publicUrl: origin,
  catalog,
  moments,
  verification,
  analyticsId,
  template: providedTemplate,
}) {
  const template =
    providedTemplate ??
    readFileSync(join(root, 'dist', 'index.html'), 'utf8')
  let siteContent = {}
  let pages = pageDefinitions(catalog, moments, siteContent)

  function update(nextSite) {
    siteContent = nextSite ?? {}
    pages = pageDefinitions(catalog, moments, siteContent)
  }

  function resolve(pathname) {
    const path = pathname.replace(/\/+$/, '') || '/'
    return pages[path] ?? null
  }

  function render(pathname, options = {}) {
    const path = pathname.replace(/\/+$/, '') || '/'
    const page = resolve(path)
    if (!page) return null
    return injectSeoHtml({
      template,
      origin,
      path,
      page,
      catalog,
      moments,
      verification,
      analyticsId,
      site: siteContent,
      ...options,
    })
  }

  function sitemapXml() {
    const entries = Object.values(pages)
      .filter(
        (page) =>
          !page.item ||
          page.item.available,
      )
      .map((page) => {
        const url = publicUrl(origin, page.path)
        return `<url><loc>${escapeHtml(url)}</loc><changefreq>weekly</changefreq><priority>${page.path === '/' ? '1.0' : '0.8'}</priority></url>`
      })
      .join('')
    return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`
  }

  function robotsTxt() {
    return [
      'User-agent: *',
      'Allow: /',
      'Disallow: /account',
      'Disallow: /checkout',
      'Disallow: /track-order',
      'Disallow: /admin',
      'Disallow: /feedback',
      'Disallow: /packaging',
      'Disallow: /promotions',
      'Disallow: /gift-meals',
      'Disallow: /reservations',
      'Disallow: /catering',
      'Disallow: /api/',
      `Sitemap: ${publicUrl(origin, '/sitemap.xml')}`,
      '',
    ].join('\n')
  }

  function privateHtml(pathname) {
    const page = {
      path: pathname,
      title: 'Haven — Private Page',
      description: 'This Haven page is private and not intended for search indexing.',
      heading: 'Haven',
      intro: 'This page is private.',
    }
    let html = injectSeoHtml({
      template,
      origin,
      path: pathname,
      page,
      catalog,
      moments,
      verification,
      analyticsId,
      site: siteContent,
    })
    html = html.replace(
      '</head>',
      '<meta name="robots" content="noindex,nofollow,noarchive"><meta name="googlebot" content="noindex,nofollow"></head>',
    )
    return html
  }

  function notFoundHtml() {
    const page = {
      path: '/404',
      title: 'Page Not Found | Haven Kitchen Concept',
      description: 'This Haven page could not be found.',
      heading: 'Page not found',
      intro: 'Return to Haven to continue exploring.',
    }
    let html = injectSeoHtml({
      template,
      origin,
      path: '/404',
      page,
      catalog,
      moments,
      verification,
      analyticsId,
      site: siteContent,
    })
    html = html.replace(
      '</head>',
      '<meta name="robots" content="noindex,nofollow"><meta name="googlebot" content="noindex,nofollow"></head>',
    )
    return html
  }

  return {
    resolve,
    update,
    render,
    sitemapXml,
    robotsTxt,
    privateHtml,
    notFoundHtml,
  }
}

export { slugify }
