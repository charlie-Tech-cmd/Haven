import express from 'express'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

const app = express()
const port = Number(process.env.PORT ?? 3001)
const root = dirname(fileURLToPath(import.meta.url))
const catalog = JSON.parse(
  readFileSync(join(root, 'server', 'catalog.json'), 'utf8'),
)
const config = JSON.parse(
  readFileSync(join(root, 'server', 'checkout-config.json'), 'utf8'),
)
const orders = new Map()

app.use(express.json({ limit: '100kb' }))

class ValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ValidationError'
  }
}

function publicConfig() {
  return {
    deliveryEnabled: config.deliveryEnabled,
    pickupEnabled: config.pickupEnabled,
    scheduledEnabled: config.scheduledEnabled,
    paymentMethods: config.paymentMethods,
  }
}

function validateFulfillment(fulfillment) {
  if (!fulfillment || !['delivery', 'pickup'].includes(fulfillment.type)) {
    throw new ValidationError('Choose a valid delivery or pickup service.')
  }
  if (
    fulfillment.type === 'delivery' &&
    !config.deliveryEnabled
  ) {
    throw new ValidationError('Delivery is not currently enabled.')
  }
  if (
    fulfillment.type === 'pickup' &&
    !config.pickupEnabled
  ) {
    throw new ValidationError('Pickup is not currently enabled.')
  }
  if (fulfillment.scheduledAt) {
    if (!config.scheduledEnabled) {
      throw new ValidationError('Scheduled orders are not currently enabled.')
    }
    const scheduledTime = new Date(fulfillment.scheduledAt)
    if (
      Number.isNaN(scheduledTime.getTime()) ||
      scheduledTime.getTime() <= Date.now()
    ) {
      throw new ValidationError('Choose a future scheduled date and time.')
    }
  }
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ValidationError('Your basket is empty.')
  }
  if (items.length > 50) {
    throw new ValidationError('The basket contains too many lines.')
  }

  return items.map((entry) => {
    if (
      !entry ||
      !Number.isInteger(entry.id) ||
      !Number.isInteger(entry.quantity) ||
      entry.quantity < 1 ||
      entry.quantity > 20
    ) {
      throw new ValidationError('A basket item has an invalid quantity.')
    }
    const item = catalog.find((candidate) => candidate.id === entry.id)
    if (!item) {
      throw new ValidationError('A basket item is no longer on the menu.')
    }
    if (!item.available) {
      throw new ValidationError(`${item.name} is currently unavailable.`)
    }
    if (!Array.isArray(entry.extras)) {
      throw new ValidationError('A basket item has invalid extras.')
    }
    if (new Set(entry.extras).size !== entry.extras.length) {
      throw new ValidationError('Duplicate extras are not allowed.')
    }
    if (
      !entry.modifiers ||
      typeof entry.modifiers !== 'object' ||
      Array.isArray(entry.modifiers)
    ) {
      throw new ValidationError('A basket item has invalid modifiers.')
    }

    const extras = entry.extras.map((extraId) => {
      const extra = item.extras.find(
        (candidate) => candidate.id === extraId,
      )
      if (!extra) {
        throw new ValidationError(
          `${item.name} has an invalid extra selection.`,
        )
      }
      return extra
    })

    for (const [modifierId, option] of Object.entries(entry.modifiers)) {
      const modifier = item.modifiers.find(
        (candidate) => candidate.id === modifierId,
      )
      if (
        !modifier ||
        typeof option !== 'string' ||
        !modifier.options.includes(option)
      ) {
        throw new ValidationError(
          `${item.name} has an invalid modifier selection.`,
        )
      }
    }

    return {
      item,
      quantity: entry.quantity,
      extras,
      modifiers: entry.modifiers,
    }
  })
}

function buildQuote(body) {
  validateFulfillment(body.fulfillment)
  const validatedItems = validateItems(body.items)

  let subtotalKobo = 0
  const items = validatedItems.map(({ item, quantity, extras, modifiers }) => {
    const extraTotal = extras.reduce(
      (sum, extra) => sum + extra.priceKobo,
      0,
    )
    const lineTotalKobo = (item.priceKobo + extraTotal) * quantity
    subtotalKobo += lineTotalKobo
    return {
      itemId: item.id,
      name: item.name,
      quantity,
      extras: extras.map((extra) => extra.id),
      modifiers,
      lineTotalKobo,
    }
  })

  let discountKobo = 0
  let discountCode = null
  if (body.discountCode) {
    if (typeof body.discountCode !== 'string') {
      throw new ValidationError('The discount code is invalid.')
    }
    const code = body.discountCode.trim().toUpperCase()
    const discount = config.discountCodes.find(
      (candidate) => candidate.code === code,
    )
    if (!discount) {
      throw new ValidationError('The discount code is not valid.')
    }
    discountCode = code
    discountKobo = Math.floor(
      (subtotalKobo * discount.percent) / 100,
    )
  }

  const deliveryFeeKobo =
    body.fulfillment.type === 'delivery'
      ? config.deliveryFeeKobo
      : config.pickupFeeKobo
  const serviceFeeKobo = config.serviceFeeKobo
  const totalKobo =
    subtotalKobo - discountKobo + deliveryFeeKobo + serviceFeeKobo

  return {
    items,
    subtotalKobo,
    discountKobo,
    deliveryFeeKobo,
    serviceFeeKobo,
    totalKobo,
    discountCode,
  }
}

function validateCustomer(customer, fulfillment) {
  if (!customer || typeof customer !== 'object') {
    throw new ValidationError('Customer information is required.')
  }
  if (
    typeof customer.name !== 'string' ||
    customer.name.trim().length < 2
  ) {
    throw new ValidationError('Enter a valid customer name.')
  }
  if (
    typeof customer.phone !== 'string' ||
    customer.phone.replace(/\D/g, '').length < 7
  ) {
    throw new ValidationError('Enter a valid contact number.')
  }
  if (
    customer.email &&
    (typeof customer.email !== 'string' ||
      !customer.email.includes('@'))
  ) {
    throw new ValidationError('Enter a valid email address.')
  }
  if (
    fulfillment.type === 'delivery' &&
    (typeof customer.address !== 'string' ||
      customer.address.trim().length < 5)
  ) {
    throw new ValidationError('Enter a valid delivery address.')
  }
  if (
    typeof customer.notes !== 'string'
  ) {
    throw new ValidationError('Order notes must be text.')
  }
  if (
    !config.paymentMethods.some(
      (method) => method.id === customer.paymentMethod,
    )
  ) {
    throw new ValidationError('Choose a valid payment method.')
  }
}

app.get('/api/checkout/config', (_request, response) => {
  response.json(publicConfig())
})

app.post('/api/checkout/quote', (request, response) => {
  try {
    response.json({ quote: buildQuote(request.body) })
  } catch (error) {
    if (error instanceof ValidationError) {
      response.status(400).json({ error: error.message })
      return
    }
    console.error(error)
    response.status(500).json({ error: 'The checkout total could not be calculated.' })
  }
})

app.post('/api/checkout/order', (request, response) => {
  try {
    validateFulfillment(request.body.fulfillment)
    validateCustomer(request.body.customer, request.body.fulfillment)
    const quote = buildQuote(request.body)
    const orderId = `HAV-${randomUUID().slice(0, 8).toUpperCase()}`
    const order = {
      orderId,
      status: 'received',
      paymentStatus: 'pending',
      quote,
      customer: {
        name: request.body.customer.name,
        phone: request.body.customer.phone,
        email: request.body.customer.email ?? '',
        address: request.body.customer.address ?? '',
        notes: request.body.customer.notes,
        paymentMethod: request.body.customer.paymentMethod,
      },
      fulfillment: request.body.fulfillment,
    }
    orders.set(orderId, order)
    response.status(201).json({ order })
  } catch (error) {
    if (error instanceof ValidationError) {
      response.status(400).json({ error: error.message })
      return
    }
    console.error(error)
    response.status(500).json({ error: 'The order could not be submitted.' })
  }
})

const dist = join(root, 'dist')
app.use(express.static(dist))
app.use((request, response, next) => {
  if (
    request.method === 'GET' &&
    request.accepts('html') &&
    !request.path.startsWith('/api/')
  ) {
    response.sendFile(join(dist, 'index.html'))
    return
  }
  next()
})

app.listen(port, () => {
  console.log(`Haven checkout server listening on http://localhost:${port}`)
})
