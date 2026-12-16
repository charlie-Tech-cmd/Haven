import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const origin = 'https://haven.test'
const workerSource = readFileSync(
  new URL('../public/service-worker.js', import.meta.url),
  'utf8',
)

function createWorker() {
  const listeners = new Map()
  const entries = new Map()
  let cacheOpenCount = 0
  const cache = {
    async match(request) {
      const url = typeof request === 'string'
        ? new URL(request, origin)
        : new URL(request.url)
      return entries.get(`${url.pathname}${url.search}`)
    },
    async put(request, response) {
      const url = typeof request === 'string'
        ? new URL(request, origin)
        : new URL(request.url)
      entries.set(`${url.pathname}${url.search}`, response)
    },
  }
  const self = {
    location: { origin },
    addEventListener(type, listener) {
      listeners.set(type, listener)
    },
  }
  runInNewContext(workerSource, {
    self,
    URL,
    Response,
    caches: {
      async open() {
        cacheOpenCount += 1
        return cache
      },
    },
    fetch: async () => {
      throw new Error('offline')
    },
  })

  return {
    entries,
    fetchHandler: listeners.get('fetch'),
    getCacheOpenCount: () => cacheOpenCount,
  }
}

function navigationEvent(path) {
  let response
  return {
    event: {
      request: {
        url: new URL(path, origin).href,
        method: 'GET',
        mode: 'navigate',
      },
      respondWith(value) {
        response = Promise.resolve(value)
      },
    },
    response: () => response,
  }
}

test('offline public pages fall back to cache without caching private APIs', async () => {
  const worker = createWorker()
  worker.entries.set(
    '/menu',
    new Response('cached public menu', { status: 200 }),
  )

  const menu = navigationEvent('/menu')
  worker.fetchHandler(menu.event)
  assert.equal(await (await menu.response()).text(), 'cached public menu')

  const apiEvent = {
    request: {
      url: `${origin}/api/orders/HAV-PRIVATE`,
      method: 'GET',
      mode: 'cors',
    },
    respondWith() {
      assert.fail('API requests must not be handled by the service worker.')
    },
  }
  const cacheOpensBeforeApi = worker.getCacheOpenCount()
  worker.fetchHandler(apiEvent)
  assert.equal(worker.getCacheOpenCount(), cacheOpensBeforeApi)
})

test('offline transaction navigation reaches the explicit offline page', async () => {
  const worker = createWorker()
  worker.entries.set(
    '/offline.html',
    new Response('No order or payment has been submitted offline.', {
      status: 200,
    }),
  )

  const checkout = navigationEvent('/checkout')
  worker.fetchHandler(checkout.event)
  const redirect = await checkout.response()
  assert.equal(redirect.status, 302)
  const fallbackUrl = redirect.headers.get('location')
  assert.match(fallbackUrl, /\/offline\.html\?transaction=1$/)

  const offlinePage = navigationEvent(fallbackUrl)
  worker.fetchHandler(offlinePage.event)
  assert.match(
    await (await offlinePage.response()).text(),
    /No order or payment has been submitted offline/,
  )
})
