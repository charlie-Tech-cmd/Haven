import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSeoModule } from './seo.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const catalog = JSON.parse(
  readFileSync(join(root, 'server', 'catalog.json'), 'utf8'),
)
const moments = JSON.parse(
  readFileSync(join(root, 'server', 'moments.json'), 'utf8'),
)
const template = `
  <!doctype html><html><head>
    <title>Starter</title>
    <meta name="description" content="Starter">
  </head><body><div id="root"></div></body></html>
`

test('SEO module renders unique public metadata and server-readable menu content', () => {
  const seo = createSeoModule({
    root,
    publicUrl: 'https://haven.example',
    catalog,
    moments,
    template,
  })
  const menuHtml = seo.render('/menu')
  assert.match(menuHtml, /<title>Haven Menu/)
  assert.match(menuHtml, /<link rel="canonical" href="https:\/\/haven\.example\/menu">/)
  assert.match(menuHtml, /Smoky party jollof/)
  assert.match(menuHtml, /<script type="application\/ld\+json">/)
  assert.match(menuHtml, /Restaurant/)
  assert.doesNotMatch(menuHtml, /"areaServed":"Nigeria"/)
})

test('SEO module renders individual meal metadata and structured data', () => {
  const seo = createSeoModule({
    root,
    publicUrl: 'https://haven.example',
    catalog,
    moments,
    template,
  })
  const html = seo.render('/menu/smoky-party-jollof')
  assert.match(html, /<title>Smoky party jollof/)
  assert.match(html, /Portion: Single portion/)
  assert.match(html, /"@type":"MenuItem"/)
  assert.match(html, /"priceCurrency":"NGN"/)
})

test('SEO pages expose published policies and verified contact links', () => {
  const seo = createSeoModule({
    root,
    publicUrl: 'https://haven.example',
    catalog,
    moments,
    template,
  })
  seo.update({
    policies: {
      published: false,
      ordering: 'Unpublished ordering draft should stay private.',
    },
  })
  assert.doesNotMatch(
    seo.render('/terms'),
    /Unpublished ordering draft should stay private/,
  )
  seo.update({
    brand: {},
    settings: {
      contact: {
        email: 'hello@haven.example',
        phone: '+2348012345678',
        whatsapp: '+2348012345678',
        serviceArea: 'Lagos',
      },
      socialLinks: { instagram: 'https://instagram.com/haven' },
    },
    policies: {
      published: true,
      ordering: 'Orders are confirmed by the service.',
      cancellations: 'Contact Haven to request cancellation.',
      delivery: 'Delivery details are confirmed at checkout.',
      refunds: 'Refunds follow payment provider processing.',
      privacy: 'Order details are used to fulfill orders.',
      feedback: 'Feedback is reviewed by Haven staff.',
    },
  })

  const terms = seo.render('/terms')
  const contact = seo.render('/contact')
  assert.match(terms, /Contact Haven to request cancellation\./)
  assert.match(contact, /mailto:hello@haven\.example/)
  assert.match(contact, /https:\/\/wa\.me\/2348012345678/)
  assert.match(contact, /WhatsApp: \+2348012345678/)
  assert.match(contact, /https:\/\/instagram\.com\/haven/)
  assert.match(contact, /Instagram: @haven — https:\/\/instagram\.com\/haven/)
})

test('SEO module creates sitemap, robots and private noindex output', () => {
  const seo = createSeoModule({
    root,
    publicUrl: 'https://haven.example',
    catalog,
    moments,
    template,
  })
  assert.match(seo.sitemapXml(), /https:\/\/haven\.example\/menu/)
  assert.match(seo.sitemapXml(), /smoky-party-jollof/)
  assert.match(seo.robotsTxt(), /Sitemap: https:\/\/haven\.example\/sitemap\.xml/)
  assert.match(seo.robotsTxt(), /Disallow: \/admin/)
  assert.match(seo.privateHtml('/account'), /noindex,nofollow/)
})
