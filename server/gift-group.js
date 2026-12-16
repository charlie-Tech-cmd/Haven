import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { loadJson, saveJson } from './json-store.js'

function safeText(value, maxLength = 120) {
  if (
    typeof value !== 'string' ||
    value.trim().length < 1 ||
    value.length > maxLength ||
    [...value].some((character) => {
      const code = character.charCodeAt(0)
      return (code <= 31 && code !== 9 && code !== 10) || code === 127
    })
  ) {
    throw new Error('A required text value is invalid.')
  }
  return value.trim()
}

function futureDate(value) {
  if (typeof value !== 'string') {
    throw new Error('A future date and time is required.')
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    throw new Error('Choose a future date and time.')
  }
  return date.toISOString()
}

function phoneNumber(value) {
  const phone = safeText(value, 40)
  if (phone.replace(/\D/g, '').length < 7) {
    throw new Error('A valid recipient phone number is required.')
  }
  return phone
}

function emailAddress(value) {
  const email = safeText(value, 254)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid organizer email address is required.')
  }
  return email
}

function createToken() {
  return randomBytes(32).toString('hex')
}

function tokenHash(value) {
  return createHash('sha256').update(value).digest()
}

function tokenMatches(expectedHash, candidate) {
  if (typeof candidate !== 'string' || typeof expectedHash !== 'string') {
    return false
  }
  const candidateHash = tokenHash(candidate)
  const expected = Buffer.from(expectedHash, 'hex')
  return (
    expected.length === candidateHash.length &&
    timingSafeEqual(expected, candidateHash)
  )
}

export function createGiftManager({ filePath } = {}) {
  const persisted = loadJson(filePath, [])
  if (!Array.isArray(persisted)) {
    throw new Error('Gift-order storage is invalid.')
  }
  const gifts = new Map(persisted.map((gift) => [gift.giftId, gift]))

  function validate(input) {
    return {
      recipientName: safeText(input.recipientName, 120),
      recipientPhone: phoneNumber(input.recipientPhone),
      recipientAddress: safeText(input.recipientAddress, 300),
      scheduledAt: futureDate(input.scheduledAt),
      message:
        typeof input.message === 'string' && input.message.trim()
          ? safeText(input.message, 280)
          : '',
    }
  }

  function publicGift(gift) {
    return {
      giftId: gift.giftId,
      orderId: gift.orderId,
      scheduledAt: gift.scheduledAt,
      status: gift.status,
      createdAt: gift.createdAt,
    }
  }

  function persist() {
    saveJson(filePath, [...gifts.values()])
  }

  function create(input) {
    const details = validate(input)
    if (typeof input.orderId !== 'string' || !input.orderId) {
      throw new Error('A valid order reference is required.')
    }
    const trackingToken = createToken()
    const gift = {
      giftId: `GIFT-${randomUUID().replaceAll('-', '').toUpperCase()}`,
      orderId: input.orderId,
      ...details,
      trackingTokenHash: tokenHash(trackingToken).toString('hex'),
      createdAt: new Date().toISOString(),
      status: 'placed',
    }
    gifts.set(gift.giftId, gift)
    try {
      persist()
    } catch (error) {
      gifts.delete(gift.giftId)
      throw error
    }
    return { gift: publicGift(gift), trackingToken }
  }

  function get(giftId, trackingToken) {
    const gift = gifts.get(giftId)
    if (!gift || !tokenMatches(gift.trackingTokenHash, trackingToken)) {
      return null
    }
    return publicGift(gift)
  }

  return { create, get, validate }
}

export function createGroupManager({ filePath } = {}) {
  const persisted = loadJson(filePath, [])
  if (!Array.isArray(persisted)) {
    throw new Error('Group-order storage is invalid.')
  }
  const groups = new Map(
    persisted.map((group) => [
      group.groupId,
      { ...group, participants: new Map(group.participants ?? []) },
    ]),
  )
  let recoveredFinalization = false

  function persist() {
    saveJson(
      filePath,
      [...groups.values()].map((group) => ({
        ...group,
        participants: [...group.participants.entries()],
      })),
    )
  }

  for (const group of groups.values()) {
    if (group.finalizing && !group.finalizedAt) {
      group.finalizing = false
      recoveredFinalization = true
    }
  }
  if (recoveredFinalization) persist()

  function create(input) {
    const groupId = `GROUP-${randomUUID().replaceAll('-', '').toUpperCase()}`
    const organizerToken = createToken()
    const shareToken = createToken()
    const group = {
      groupId,
      title: safeText(input.title, 120),
      organizerName: safeText(input.organizerName, 120),
      organizerEmail: emailAddress(input.organizerEmail),
      cutoffAt: futureDate(input.cutoffAt),
      organizerTokenHash: tokenHash(organizerToken).toString('hex'),
      shareTokenHash: tokenHash(shareToken).toString('hex'),
      participants: new Map(),
      finalizedAt: null,
      finalizing: false,
      orderId: null,
      createdAt: new Date().toISOString(),
    }
    groups.set(groupId, group)
    try {
      persist()
    } catch (error) {
      groups.delete(groupId)
      throw error
    }
    return {
      ...publicGroup(group, 'organizer'),
      organizerToken,
      shareToken,
    }
  }

  function getGroup(groupId) {
    const group = groups.get(groupId)
    if (!group) throw new Error('Group order was not found.')
    return group
  }

  function join(groupId, shareToken, participantName) {
    const group = getGroup(groupId)
    if (!tokenMatches(group.shareTokenHash, shareToken)) {
      throw new Error('The group link token is invalid.')
    }
    if (group.finalizedAt || group.finalizing) {
      throw new Error('The group order is already closed.')
    }
    if (Date.now() >= new Date(group.cutoffAt).getTime()) {
      throw new Error('The group order cutoff time has passed.')
    }
    const participantId = `PART-${randomUUID().replaceAll('-', '').toUpperCase()}`
    const participantToken = createToken()
    group.participants.set(participantId, {
      participantId,
      participantTokenHash: tokenHash(participantToken).toString('hex'),
      name: safeText(participantName, 120),
      items: [],
      notes: '',
      updatedAt: new Date().toISOString(),
    })
    try {
      persist()
    } catch (error) {
      group.participants.delete(participantId)
      throw error
    }
    return {
      participant: {
        participantId,
        participantToken,
        groupId,
        title: group.title,
        cutoffAt: group.cutoffAt,
      },
    }
  }

  function updateParticipant(groupId, participantId, participantToken, input) {
    const group = getGroup(groupId)
    if (group.finalizedAt || group.finalizing) {
      throw new Error('The group order is already closed.')
    }
    if (Date.now() >= new Date(group.cutoffAt).getTime()) {
      throw new Error('The group order cutoff time has passed.')
    }
    const participant = group.participants.get(participantId)
    if (
      !participant ||
      !tokenMatches(participant.participantTokenHash, participantToken)
    ) {
      throw new Error('Participant permission was not validated.')
    }
    if (!Array.isArray(input.items) || input.items.length > 50) {
      throw new Error('Participant meal selections are invalid.')
    }
    const items = input.items.map((item) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !Number.isInteger(item.id) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 50 ||
        !Array.isArray(item.extras) ||
        !item.extras.every((extra) => typeof extra === 'string') ||
        !item.modifiers ||
        typeof item.modifiers !== 'object' ||
        Array.isArray(item.modifiers) ||
        !Object.values(item.modifiers).every(
          (modifier) => typeof modifier === 'string',
        )
      ) {
        throw new Error('Participant meal selections are invalid.')
      }
      return {
        id: item.id,
        quantity: item.quantity,
        extras: [...item.extras],
        modifiers: { ...item.modifiers },
      }
    })
    const previousItems = participant.items
    const previousNotes = participant.notes
    participant.items = items
    participant.notes =
      typeof input.notes === 'string' ? input.notes.slice(0, 300) : ''
    participant.updatedAt = new Date().toISOString()
    try {
      persist()
    } catch (error) {
      participant.items = previousItems
      participant.notes = previousNotes
      throw error
    }
    return publicParticipant(participant)
  }

  function publicParticipant(participant) {
    return {
      participantId: participant.participantId,
      name: participant.name,
      items: participant.items,
      notes: participant.notes,
      updatedAt: participant.updatedAt,
    }
  }

  function publicGroup(group, role, participantId = null) {
    const participants =
      role === 'organizer'
        ? [...group.participants.values()].map(publicParticipant)
        : participantId && group.participants.has(participantId)
          ? [publicParticipant(group.participants.get(participantId))]
          : []
    return {
      groupId: group.groupId,
      title: group.title,
      cutoffAt: group.cutoffAt,
      finalizedAt: group.finalizedAt,
      orderId: role === 'organizer' ? group.orderId : null,
      participants,
      role,
    }
  }

  function get(groupId, tokenValue) {
    const group = getGroup(groupId)
    if (tokenMatches(group.organizerTokenHash, tokenValue)) {
      return publicGroup(group, 'organizer')
    }
    for (const participant of group.participants.values()) {
      if (tokenMatches(participant.participantTokenHash, tokenValue)) {
        return publicGroup(group, 'participant', participant.participantId)
      }
    }
    throw new Error('Group permission was not validated.')
  }

  function finalize(groupId, organizerToken) {
    const group = getGroup(groupId)
    if (!tokenMatches(group.organizerTokenHash, organizerToken)) {
      throw new Error('Organizer permission was not validated.')
    }
    if (group.finalizedAt || group.finalizing) {
      throw new Error('The group order was already finalized.')
    }
    if (group.participants.size === 0) {
      throw new Error('Add at least one participant before finalizing.')
    }
    const items = [...group.participants.values()].flatMap(
      (participant) => participant.items,
    )
    if (items.length === 0) {
      throw new Error('Add at least one meal before finalizing.')
    }
    group.finalizing = true
    try {
      persist()
    } catch (error) {
      group.finalizing = false
      throw error
    }
    return {
      groupId,
      title: group.title,
      organizerName: group.organizerName,
      organizerEmail: group.organizerEmail,
      items,
    }
  }

  function setOrderId(groupId, organizerToken, orderId) {
    const group = getGroup(groupId)
    if (!tokenMatches(group.organizerTokenHash, organizerToken)) {
      throw new Error('Organizer permission was not validated.')
    }
    if (!group.finalizing || group.finalizedAt) {
      throw new Error('The group order is not awaiting checkout.')
    }
    if (typeof orderId !== 'string' || orderId.length < 1) {
      throw new Error('A valid final order reference is required.')
    }
    group.orderId = orderId
    group.finalizedAt = new Date().toISOString()
    group.finalizing = false
    try {
      persist()
    } catch (error) {
      group.orderId = null
      group.finalizedAt = null
      group.finalizing = true
      throw error
    }
  }

  function cancelFinalize(groupId, organizerToken) {
    const group = getGroup(groupId)
    if (!tokenMatches(group.organizerTokenHash, organizerToken)) {
      throw new Error('Organizer permission was not validated.')
    }
    if (group.finalizing && !group.orderId) {
      group.finalizing = false
      persist()
    }
  }

  return {
    create,
    join,
    updateParticipant,
    get,
    finalize,
    setOrderId,
    cancelFinalize,
  }
}
