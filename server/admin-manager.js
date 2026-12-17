import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { loadJson, saveJson } from './json-store.js'

const staffPermissions = [
  'overview',
  'orders',
  'menu',
  'customers',
  'moments',
  'promotions',
  'qr',
  'seo',
  'payments',
  'feedback',
  'rewards',
  'inventory',
  'analytics',
  'reservations',
  'settings',
  'kitchen',
]

const pagePaths = [
  '/',
  '/menu',
  '/moments',
  '/about',
  '/mission',
  '/vision',
  '/values',
  '/contact',
  '/faq',
  '/privacy',
  '/terms',
  '/delivery-pickup',
]

function clone(value) {
  return structuredClone(value)
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function text(value, field, maxLength, allowEmpty = false) {
  if (
    typeof value !== 'string' ||
    value.length > maxLength ||
    (!allowEmpty && value.trim().length === 0)
  ) {
    throw new Error(`${field} is invalid.`)
  }
  return value.trim()
}

function validStringList(value, field, maxItems = 100) {
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new Error(`${field} must be a list.`)
  }
  const result = value.map((entry) => text(entry, field, 100))
  if (new Set(result.map((entry) => entry.toLowerCase())).size !== result.length) {
    throw new Error(`${field} entries must be unique.`)
  }
  return result
}

function validMenu(items) {
  if (!Array.isArray(items) || items.length > 500) {
    throw new Error('Menu items must be a list.')
  }
  const ids = new Set()
  const slugs = new Set()
  return items.map((item) => {
    if (
      !isRecord(item) ||
      !Number.isSafeInteger(item.id) ||
      item.id < 1 ||
      ids.has(item.id)
    ) {
      throw new Error('Menu item identifiers must be unique positive integers.')
    }
    ids.add(item.id)
    const slug = text(item.slug, 'Menu slug', 100)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slugs.has(slug)) {
      throw new Error('Menu slugs must be unique lowercase URL slugs.')
    }
    slugs.add(slug)
    if (!Number.isSafeInteger(item.priceKobo) || item.priceKobo < 0) {
      throw new Error('Menu item price must be a non-negative integer in kobo.')
    }
    if (typeof item.available !== 'boolean') {
      throw new Error('Menu item availability must be explicit.')
    }
    if (
      !Array.isArray(item.extras) ||
      !Array.isArray(item.modifiers) ||
      !Array.isArray(item.ingredients) ||
      !Array.isArray(item.allergens) ||
      !Array.isArray(item.dietary)
    ) {
      throw new Error('Menu item options and ingredient details must be lists.')
    }
    return {
      ...clone(item),
      adminAvailable:
        typeof item.adminAvailable === 'boolean'
          ? item.adminAvailable
          : item.available,
      name: text(item.name, 'Menu item name', 120),
      description: text(item.description, 'Menu item description', 2000, true),
      category: text(item.category, 'Menu category', 80),
      portion: text(item.portion ?? '', 'Menu portion', 100, true),
      image: text(item.image ?? '', 'Menu image URL', 5000, true),
      popularity:
        Number.isSafeInteger(item.popularity) && item.popularity >= 0
          ? item.popularity
          : 0,
      suggestedItemIds: Array.isArray(item.suggestedItemIds)
        ? [...new Set(item.suggestedItemIds)].filter(
            (id) => Number.isSafeInteger(id) && id > 0,
          )
        : [],
      ingredients: validStringList(item.ingredients, 'Ingredients'),
      allergens: validStringList(item.allergens, 'Allergens'),
      dietary: validStringList(item.dietary, 'Dietary information'),
    }
  })
}

function validMoments(moments, menuIds) {
  if (!Array.isArray(moments) || moments.length > 100) {
    throw new Error('Haven Moments must be a list.')
  }
  const ids = new Set()
  return moments.map((moment) => {
    if (
      !isRecord(moment) ||
      typeof moment.id !== 'string' ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(moment.id) ||
      ids.has(moment.id)
    ) {
      throw new Error('Haven Moment identifiers must be unique URL slugs.')
    }
    ids.add(moment.id)
    if (
      typeof moment.active !== 'boolean' ||
      !Array.isArray(moment.itemIds) ||
      moment.itemIds.some((id) => !menuIds.has(id))
    ) {
      throw new Error('Haven Moment items or publication state are invalid.')
    }
    return {
      ...clone(moment),
      title: text(moment.title, 'Haven Moment title', 120),
      description: text(moment.description, 'Haven Moment description', 2000, true),
      itemIds: [...new Set(moment.itemIds)],
      suggestedExtraIds: Array.isArray(moment.suggestedExtraIds)
        ? validStringList(moment.suggestedExtraIds, 'Suggested extras')
        : [],
      scheduledService: moment.scheduledService === true,
    }
  })
}

function validSite(site, reservationsEnabled) {
  if (!isRecord(site) || !isRecord(site.brand) || !isRecord(site.settings)) {
    throw new Error('Published site content is invalid.')
  }
  if (!Array.isArray(site.brand.values)) {
    throw new Error('Core values must be a list.')
  }
  const brand = {
    mission: text(site.brand.mission, 'Mission', 4000),
    vision: text(site.brand.vision, 'Vision', 4000),
    story: text(site.brand.story ?? '', 'Brand story', 8000, true),
    values: site.brand.values
      .slice(0, 30)
      .map((value) => ({
          id: text(value.id, 'Core value identifier', 80),
          title: text(value.title, 'Core value title', 120),
          description: text(value.description, 'Core value description', 1000),
        })),
  }
  if (
    new Set(brand.values.map((value) => value.id)).size !== brand.values.length
  ) {
    throw new Error('Core value identifiers must be unique.')
  }

  const settings = site.settings
  const categories = validStringList(settings.categories, 'Categories', 100)
  const deliveryZoneInput = settings.deliveryZones ?? []
  if (!Array.isArray(deliveryZoneInput) || deliveryZoneInput.length > 100) {
    throw new Error('Delivery zones must be a list.')
  }
  const deliveryZones = deliveryZoneInput.map((zone) => {
    if (
      !isRecord(zone) ||
      typeof zone.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(zone.id) ||
      !Number.isSafeInteger(zone.feeKobo) ||
      zone.feeKobo < 0 ||
      zone.feeKobo > 100_000_000 ||
      typeof zone.active !== 'boolean'
    ) {
      throw new Error('A delivery zone is invalid.')
    }
    return {
      id: zone.id,
      name: text(zone.name, 'Delivery zone name', 120),
      feeKobo: zone.feeKobo,
      active: zone.active,
    }
  })
  if (new Set(deliveryZones.map((zone) => zone.id)).size !== deliveryZones.length) {
    throw new Error('Delivery zone identifiers must be unique.')
  }
  const optionalServices = settings.optionalServices
  const contact = settings.contact
  if (!isRecord(optionalServices) || !isRecord(contact)) {
    throw new Error('Service settings or contact details are invalid.')
  }
  const normalizedServices = {
    promotions: optionalServices.promotions === true,
    giftMeals: optionalServices.giftMeals === true,
    reservations: reservationsEnabled && optionalServices.reservations === true,
    catering: optionalServices.catering === true,
  }
  const normalizedContact = {
    email: text(contact.email ?? '', 'Contact email', 254, true),
    phone: text(contact.phone ?? '', 'Contact telephone', 80, true),
    address: text(contact.address ?? '', 'Business address', 300, true),
    hours: text(contact.hours ?? '', 'Opening hours', 1000, true),
    serviceArea: text(contact.serviceArea ?? '', 'Service area', 300, true),
    whatsapp: text(contact.whatsapp ?? '', 'WhatsApp contact', 80, true),
  }
  if (normalizedContact.whatsapp) {
    const whatsappDigits = normalizedContact.whatsapp.replace(/\D/g, '')
    if (
      !/^\+?[0-9][0-9 ()-]{6,19}$/.test(normalizedContact.whatsapp) ||
      whatsappDigits.length < 7 ||
      whatsappDigits.length > 15
    ) {
      throw new Error(
        'WhatsApp contact must be a phone number in international format.',
      )
    }
  }
  if (
    normalizedContact.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedContact.email)
  ) {
    throw new Error('Contact email is invalid.')
  }
  const socialLinks = isRecord(settings.socialLinks) ? settings.socialLinks : {}
  const normalizedSocialLinks = {}
  for (const [platform, link] of Object.entries(socialLinks)) {
    const url = text(link, `${platform} social link`, 500, true)
    if (url) {
      let parsed
      try {
        parsed = new URL(url)
      } catch {
        throw new Error(`${platform} social link must be a valid HTTPS URL.`)
      }
      if (parsed.protocol !== 'https:') {
        throw new Error(`${platform} social link must use HTTPS.`)
      }
    }
    normalizedSocialLinks[platform] = url
  }

  const metadataInput = isRecord(site.seo) ? site.seo : {}
  const seo = {}
  for (const path of pagePaths) {
    const metadata = metadataInput[path]
    if (metadata === undefined) continue
    if (!isRecord(metadata)) throw new Error(`Metadata for ${path} is invalid.`)
    seo[path] = {
      title: text(metadata.title, 'Page title', 160),
      description: text(metadata.description, 'Page description', 320),
    }
  }

  const policiesInput = isRecord(site.policies) ? site.policies : {}
  const policies = {}
  for (const policy of [
    'ordering',
    'cancellations',
    'delivery',
    'refunds',
    'privacy',
    'feedback',
  ]) {
    policies[policy] = text(
      policiesInput[policy] ?? '',
      `${policy} policy`,
      8000,
      true,
    )
  }
  const policiesPublished = policiesInput.published === true
  if (
    policiesPublished &&
    Object.values(policies).some((policy) => policy.trim().length === 0)
  ) {
    throw new Error('All policy sections must be completed before publication.')
  }

  return {
    brand,
    settings: {
      categories,
      deliveryZones,
      optionalServices: normalizedServices,
      contact: normalizedContact,
      socialLinks: normalizedSocialLinks,
    },
    seo,
    policies: { ...policies, published: policiesPublished },
  }
}

function tokenMatches(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false
  const providedBuffer = Buffer.from(provided)
  const expectedBuffer = Buffer.from(expected)
  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  )
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function mergeContactDefaults(state, initialState) {
  const settings = state?.site?.settings
  const defaultSettings = initialState?.site?.settings
  if (!isRecord(settings) || !isRecord(defaultSettings)) return false

  let changed = false
  for (const key of ['contact', 'socialLinks']) {
    const current = settings[key]
    const defaults = defaultSettings[key]
    if (!isRecord(current) || !isRecord(defaults)) continue
    for (const [field, value] of Object.entries(defaults)) {
      if (!current[field] && value) {
        current[field] = value
        changed = true
      }
    }
  }
  return changed
}

export function createAdminManager({
  filePath,
  staffFilePath,
  adminToken,
  initialState,
  reservationsEnabled = false,
}) {
  let state = loadJson(filePath, {
    ...clone(initialState),
    inventory: [],
    inventoryLedger: [],
    promotions: [],
    feedback: [],
    analyticsEvents: [],
    auditLog: [],
  })
  const normalizedMenuItems = validMenu(state.menuItems)
  if (JSON.stringify(normalizedMenuItems) !== JSON.stringify(state.menuItems)) {
    state = { ...state, menuItems: normalizedMenuItems }
    saveJson(filePath, state)
  }
  const normalizedSite = validSite(state.site, reservationsEnabled)
  if (JSON.stringify(normalizedSite) !== JSON.stringify(state.site)) {
    state = { ...state, site: normalizedSite }
    saveJson(filePath, state)
  }
  if (mergeContactDefaults(state, initialState)) {
    saveJson(filePath, state)
  }
  let staff = loadJson(staffFilePath, [])

  function persistState() {
    saveJson(filePath, state)
  }

  function persistStaff() {
    saveJson(staffFilePath, staff)
  }

  function authorize(token, permission) {
    if (adminToken && tokenMatches(token, adminToken)) {
      return { authorized: true, isOwner: true, staffId: null, permissions: ['*'] }
    }
    if (typeof token !== 'string' || token.length < 20) {
      return { authorized: false, isOwner: false, staffId: null, permissions: [] }
    }
    const tokenHash = hashToken(token)
    const account = staff.find((entry) => entry.tokenHash === tokenHash && !entry.revokedAt)
    if (!account) {
      return { authorized: false, isOwner: false, staffId: null, permissions: [] }
    }
    const permissions = [...account.permissions]
    return {
      authorized: !permission || permissions.includes(permission),
      isOwner: false,
      staffId: account.id,
      permissions,
    }
  }

  function listStaff() {
    return staff.map(({ tokenHash, ...account }) => ({ ...account }))
  }

  function createStaff(input) {
    if (!isRecord(input)) throw new Error('Staff details are invalid.')
    const name = text(input.name, 'Staff name', 100)
    if (!Array.isArray(input.permissions) || input.permissions.length === 0) {
      throw new Error('Select at least one staff permission.')
    }
    const permissions = [...new Set(input.permissions)]
    if (permissions.some((permission) => !staffPermissions.includes(permission))) {
      throw new Error('A staff permission is not recognized.')
    }
    const token = randomBytes(32).toString('hex')
    const account = {
      id: randomUUID(),
      name,
      permissions,
      createdAt: new Date().toISOString(),
      revokedAt: null,
      tokenHash: hashToken(token),
    }
    staff.push(account)
    persistStaff()
    const { tokenHash, ...publicAccount } = account
    return { account: publicAccount, token }
  }

  function revokeStaff(id) {
    const account = staff.find((entry) => entry.id === id && !entry.revokedAt)
    if (!account) throw new Error('Active staff account was not found.')
    account.revokedAt = new Date().toISOString()
    persistStaff()
    const { tokenHash, ...publicAccount } = account
    return publicAccount
  }

  function getSite() {
    const inventory = state.inventory
    const menuItems = state.menuItems.map((item) => {
      const adminAvailable =
        typeof item.adminAvailable === 'boolean'
          ? item.adminAvailable
          : item.available
      const recipe = inventory.flatMap((ingredient) =>
        ingredient.recipe
          .filter((entry) => entry.itemId === item.id)
          .map((entry) => ({
            stockQuantity: ingredient.stockQuantity,
            quantityPerServing: entry.quantityPerServing,
          })),
      )
      return {
        ...item,
        available:
          adminAvailable &&
          recipe.every(
            (entry) => entry.stockQuantity >= entry.quantityPerServing,
          ),
        adminAvailable,
      }
    })
    return {
      site: clone(state.site),
      menuItems: clone(menuItems),
      moments: clone(state.moments),
      promotions: clone(state.promotions),
    }
  }

  function updateSite(input) {
    if (!isRecord(input)) throw new Error('Site content is invalid.')
    const menuItems = validMenu(input.menuItems)
    const menuIds = new Set(menuItems.map((item) => item.id))
    const moments = validMoments(input.moments, menuIds)
    const site = validSite(input.site, reservationsEnabled)
    for (const item of menuItems) {
      if (!site.settings.categories.includes(item.category)) {
        throw new Error(`Menu category "${item.category}" does not exist.`)
      }
    }
    state = { ...state, site, menuItems, moments }
    persistState()
    return getSite()
  }

  function listInventory() {
    return {
      items: clone(state.inventory).map((item) => ({
        ...item,
        lowStock: item.stockQuantity <= item.lowStockThreshold,
      })),
      ledger: clone(state.inventoryLedger),
      menuItems: clone(state.menuItems).map((item) => ({
        id: item.id,
        name: item.name,
        available: item.available,
      })),
    }
  }

  function saveIngredient(input) {
    if (!isRecord(input)) throw new Error('Ingredient details are invalid.')
    const name = text(input.name, 'Ingredient name', 120)
    const unit = text(input.unit, 'Ingredient unit', 40)
    const supplier = text(input.supplier ?? '', 'Supplier', 160, true)
    const stockQuantity = input.stockQuantity
    const lowStockThreshold = input.lowStockThreshold
    if (
      !Number.isFinite(stockQuantity) ||
      stockQuantity < 0 ||
      !Number.isFinite(lowStockThreshold) ||
      lowStockThreshold < 0
    ) {
      throw new Error('Stock and low-stock threshold must be non-negative numbers.')
    }
    if (!Array.isArray(input.recipe)) throw new Error('Ingredient recipes must be a list.')
    const recipe = input.recipe.map((entry) => {
      if (
        !isRecord(entry) ||
        !Number.isSafeInteger(entry.itemId) ||
        !state.menuItems.some((item) => item.id === entry.itemId) ||
        !Number.isFinite(entry.quantityPerServing) ||
        entry.quantityPerServing <= 0
      ) {
        throw new Error('An ingredient recipe entry is invalid.')
      }
      return {
        itemId: entry.itemId,
        quantityPerServing: entry.quantityPerServing,
      }
    })
    const existingIndex = input.id
      ? state.inventory.findIndex((entry) => entry.id === input.id)
      : -1
    const existing = existingIndex >= 0 ? state.inventory[existingIndex] : null
    const id = existing?.id ?? randomUUID()
    const item = {
      id,
      name,
      unit,
      supplier,
      stockQuantity,
      lowStockThreshold,
      recipe,
      updatedAt: new Date().toISOString(),
    }
    if (existing) {
      if (existing.stockQuantity !== stockQuantity) {
        throw new Error('Use a stock adjustment to change the current quantity.')
      }
      state.inventory[existingIndex] = item
    } else {
      state.inventory.push(item)
      state.inventoryLedger.push({
        id: randomUUID(),
        ingredientId: id,
        delta: stockQuantity,
        previousQuantity: 0,
        newQuantity: stockQuantity,
        reason: 'Opening balance',
        actor: 'admin',
        occurredAt: item.updatedAt,
      })
    }
    persistState()
    return clone(item)
  }

  function adjustInventory(id, input, actor) {
    const item = state.inventory.find((entry) => entry.id === id)
    if (!item) throw new Error('Ingredient was not found.')
    if (
      !isRecord(input) ||
      !Number.isFinite(input.delta) ||
      input.delta === 0
    ) {
      throw new Error('Stock adjustment must be a non-zero number.')
    }
    const reason = text(input.reason, 'Stock adjustment reason', 500)
    const newQuantity = item.stockQuantity + input.delta
    if (!Number.isFinite(newQuantity) || newQuantity < 0) {
      throw new Error('Stock adjustment cannot reduce inventory below zero.')
    }
    const previousQuantity = item.stockQuantity
    item.stockQuantity = newQuantity
    item.updatedAt = new Date().toISOString()
    state.inventoryLedger.push({
      id: randomUUID(),
      ingredientId: id,
      delta: input.delta,
      previousQuantity,
      newQuantity,
      reason,
      actor,
      occurredAt: item.updatedAt,
    })
    persistState()
    return clone(item)
  }

  function listPromotions() {
    return clone(state.promotions)
  }

  function savePromotion(input) {
    if (!isRecord(input)) throw new Error('Promotion details are invalid.')
    const code = text(input.code, 'Promotion code', 32).toUpperCase()
    if (!/^[A-Z0-9_-]+$/.test(code)) throw new Error('Promotion code is invalid.')
    const percent = input.percent
    if (!Number.isInteger(percent) || percent < 1 || percent > 100) {
      throw new Error('Promotion discount must be between 1 and 100 percent.')
    }
    if (typeof input.active !== 'boolean') {
      throw new Error('Promotion availability must be explicit.')
    }
    const destination = text(input.destination, 'Campaign destination', 500)
    if (!destination.startsWith('/') || destination.startsWith('//')) {
      throw new Error('Campaign destinations must be safe Haven site paths.')
    }
    const startAt = input.startAt ? new Date(input.startAt) : null
    const endAt = input.endAt ? new Date(input.endAt) : null
    if (
      (startAt && Number.isNaN(startAt.getTime())) ||
      (endAt && Number.isNaN(endAt.getTime())) ||
      (startAt && endAt && endAt <= startAt)
    ) {
      throw new Error('Promotion dates are invalid.')
    }
    const existing = state.promotions.find((entry) => entry.id === input.id)
    const promotion = {
      id: existing?.id ?? randomUUID(),
      title: text(input.title, 'Promotion title', 120),
      description: text(input.description ?? '', 'Promotion description', 1000, true),
      code,
      percent,
      destination,
      startAt: startAt?.toISOString() ?? null,
      endAt: endAt?.toISOString() ?? null,
      active: input.active,
      updatedAt: new Date().toISOString(),
    }
    if (
      state.promotions.some(
        (entry) => entry.id !== promotion.id && entry.code === promotion.code,
      )
    ) {
      throw new Error('Promotion codes must be unique.')
    }
    if (existing) {
      state.promotions = state.promotions.map((entry) =>
        entry.id === existing.id ? promotion : entry,
      )
    } else {
      state.promotions.push(promotion)
    }
    persistState()
    return clone(promotion)
  }

  function promotionForCode(code) {
    if (!state.site.settings.optionalServices.promotions) return null
    const now = Date.now()
    return (
      state.promotions.find((promotion) => {
        if (!promotion.active || promotion.code !== code) return false
        if (promotion.startAt && Date.parse(promotion.startAt) > now) return false
        if (promotion.endAt && Date.parse(promotion.endAt) <= now) return false
        return true
      }) ?? null
    )
  }

  function addFeedback(feedback) {
    state.feedback.push(feedback)
    persistState()
  }

  function listFeedback() {
    return clone(state.feedback)
  }

  function updateFeedback(id, input) {
    const feedback = state.feedback.find((entry) => entry.id === id)
    if (!feedback) throw new Error('Feedback was not found.')
    if (!isRecord(input) || !['new', 'reviewed', 'resolved'].includes(input.status)) {
      throw new Error('Feedback status is invalid.')
    }
    feedback.status = input.status
    feedback.reviewedAt = new Date().toISOString()
    persistState()
    return clone(feedback)
  }

  function recordAnalyticsEvent(event) {
    if (state.analyticsEvents.some((entry) => entry.eventId === event.eventId)) {
      return false
    }
    state.analyticsEvents.push(event)
    if (state.analyticsEvents.length > 100000) state.analyticsEvents.shift()
    persistState()
    return true
  }

  function analyticsEvents() {
    return clone(state.analyticsEvents)
  }

  function recordAuditEvent(input) {
    if (!isRecord(input)) throw new Error('Audit event is invalid.')
    const action = text(input.action, 'Audit action', 80)
    if (!/^[a-z][a-z0-9._-]*$/.test(action)) {
      throw new Error('Audit action is invalid.')
    }
    const event = {
      id: randomUUID(),
      actor: text(input.actor, 'Audit actor', 120),
      action,
      resourceId: text(input.resourceId ?? '', 'Audit resource', 120, true),
      occurredAt: new Date().toISOString(),
    }
    const previous = Array.isArray(state.auditLog) ? state.auditLog : []
    state = {
      ...state,
      auditLog: [...previous.slice(-9999), event],
    }
    persistState()
    return clone(event)
  }

  function auditEvents() {
    return clone(Array.isArray(state.auditLog) ? state.auditLog : [])
  }

  return {
    authorize,
    listStaff,
    createStaff,
    revokeStaff,
    getSite,
    updateSite,
    listInventory,
    saveIngredient,
    adjustInventory,
    listPromotions,
    savePromotion,
    promotionForCode,
    addFeedback,
    listFeedback,
    updateFeedback,
    recordAnalyticsEvent,
    analyticsEvents,
    recordAuditEvent,
    auditEvents,
    staffPermissions: [...staffPermissions],
  }
}
