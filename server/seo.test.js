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
