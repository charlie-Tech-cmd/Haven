import { randomUUID } from 'node:crypto'
import { loadJson, saveJson } from './json-store.js'

const maximumRuleValue = 1000000000

function ruleNumber(value, name, minimum, maximum = maximumRuleValue) {
  if (
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new Error(`The rewards rule "${name}" is invalid.`)
  }
  return value
}

export function createRewardsManager(initialRules = {}, { filePath } = {}) {
  const rules = {
    repeatOrderPoints: ruleNumber(
      initialRules.repeatOrderPoints ?? 10,
      'repeatOrderPoints',
      0,
    ),
    pointsPerKobo: ruleNumber(
      initialRules.pointsPerKobo ?? 0,
      'pointsPerKobo',
      0,
    ),
    redemptionKoboPerPoint: ruleNumber(
      initialRules.redemptionKoboPerPoint ?? 0,
      'redemptionKoboPerPoint',
      0,
      1000000,
    ),
    expirationDays: ruleNumber(
      initialRules.expirationDays ?? 365,
      'expirationDays',
      1,
      36500,
    ),
  }
  const persisted = loadJson(filePath, { ledger: [], completedOrders: [] })
  if (
    !persisted ||
    !Array.isArray(persisted.ledger) ||
    !Array.isArray(persisted.completedOrders)
  ) {
    throw new Error('Rewards-ledger storage is invalid.')
  }
  const ledger = persisted.ledger
  const completedOrders = persisted.completedOrders

  function validateProfile(profileId) {
    if (
      typeof profileId !== 'string' ||
      profileId.length < 10 ||
      profileId.length > 100 ||
      !/^[a-zA-Z0-9_-]+$/.test(profileId)
    ) {
      throw new Error('A valid rewards profile identifier is required.')
    }
  }

  function profileEntries(profileId) {
    validateProfile(profileId)
    return ledger.filter((entry) => entry.profileId === profileId)
  }

  function commit(change) {
    const ledgerLength = ledger.length
    const completedLength = completedOrders.length
    try {
      const result = change()
      saveJson(filePath, { ledger, completedOrders })
      return result
    } catch (error) {
      ledger.length = ledgerLength
      completedOrders.length = completedLength
      throw error
    }
  }

  function creditLots(profileId) {
    const lots = new Map()
    for (const entry of profileEntries(profileId)) {
      if (entry.points > 0) {
        lots.set(entry.id, {
          id: entry.id,
          points: entry.points,
          remaining: entry.points,
          expiresAt: entry.expiresAt,
          createdAt: entry.createdAt,
        })
      }
      for (const allocation of entry.allocations ?? []) {
        const lot = lots.get(allocation.transactionId)
        if (lot) lot.remaining -= allocation.points
      }
    }
    return [...lots.values()]
  }

  function availableLots(profileId, now = Date.now()) {
    return creditLots(profileId)
      .filter(
        (lot) =>
          lot.remaining > 0 &&
          (!lot.expiresAt || new Date(lot.expiresAt).getTime() > now),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  function activeBalance(profileId) {
    return availableLots(profileId).reduce(
      (sum, lot) => sum + lot.remaining,
      0,
    )
  }

  function allocate(profileId, points, now = Date.now()) {
    let remaining = points
    const allocations = []
    for (const lot of availableLots(profileId, now)) {
      const amount = Math.min(remaining, lot.remaining)
      if (amount > 0) {
        allocations.push({ transactionId: lot.id, points: amount })
        remaining -= amount
      }
      if (remaining === 0) break
    }
    if (remaining > 0) {
      throw new Error('The rewards balance is insufficient.')
    }
    return allocations
  }

  function makeEntry(profileId, points, type, reason, actor, expiresAt, allocations) {
    const entry = {
      id: `RW-${randomUUID().replaceAll('-', '').toUpperCase()}`,
      profileId,
      points,
      type,
      reason: String(reason ?? '').slice(0, 300),
      actor,
      status: 'recorded',
      createdAt: new Date().toISOString(),
      expiresAt: expiresAt ?? null,
      allocations,
    }
    ledger.push(entry)
    return entry
  }

  function record(profileId, points, type, reason, actor = 'system', expiresAt = null) {
    validateProfile(profileId)
    if (!Number.isSafeInteger(points) || points === 0) {
      throw new Error('Reward points must be a non-zero integer.')
    }
    const allocations =
      points < 0 ? allocate(profileId, Math.abs(points)) : []
    return commit(() =>
      makeEntry(profileId, points, type, reason, actor, expiresAt, allocations),
    )
  }

  function issue(profileId, points, reason, actor = 'system') {
    if (!Number.isSafeInteger(points) || points < 1 || points > maximumRuleValue) {
      throw new Error('Issued reward points must be positive.')
    }
    const expiresAt = new Date(
      Date.now() + rules.expirationDays * 86400000,
    ).toISOString()
    return record(profileId, points, 'issue', reason, actor, expiresAt)
  }

  function adjust(profileId, points, reason, actor = 'admin') {
    if (
      !Number.isSafeInteger(points) ||
      points === 0 ||
      Math.abs(points) > maximumRuleValue
    ) {
      throw new Error('Adjusted reward points must be a non-zero integer.')
    }
    return record(profileId, points, 'adjustment', reason, actor)
  }

  function redeem(profileId, points, reason, actor = 'customer') {
    if (
      !Number.isSafeInteger(points) ||
      points < 1 ||
      points > maximumRuleValue
    ) {
      throw new Error('Redeemed reward points must be positive.')
    }
    return record(profileId, -points, 'redemption', reason, actor)
  }

  function expire(profileId) {
    validateProfile(profileId)
    const now = Date.now()
    const expiredLots = creditLots(profileId).filter(
      (lot) =>
        lot.remaining > 0 &&
        lot.expiresAt &&
        new Date(lot.expiresAt).getTime() <= now,
    )
    if (expiredLots.length === 0) return 0
    return commit(() => {
      let total = 0
      for (const lot of expiredLots) {
        const points = lot.remaining
        makeEntry(
          profileId,
          -points,
          'expiration',
          `Expiration of reward transaction ${lot.id}`,
          'system',
          null,
          [{ transactionId: lot.id, points }],
        )
        total += points
      }
      return total
    })
  }

  function balance(profileId) {
    expire(profileId)
    return {
      profileId,
      balance: activeBalance(profileId),
      rules: { ...rules },
      ledger: profileEntries(profileId).map((entry) => ({ ...entry })),
    }
  }

  function updateRules(nextRules) {
    if (!nextRules || typeof nextRules !== 'object' || Array.isArray(nextRules)) {
      throw new Error('Rewards rules must be an object.')
    }
    const updated = { ...rules }
    if (nextRules.repeatOrderPoints !== undefined) {
      updated.repeatOrderPoints = ruleNumber(
        nextRules.repeatOrderPoints,
        'repeatOrderPoints',
        0,
      )
    }
    if (nextRules.pointsPerKobo !== undefined) {
      updated.pointsPerKobo = ruleNumber(
        nextRules.pointsPerKobo,
        'pointsPerKobo',
        0,
      )
    }
    if (nextRules.redemptionKoboPerPoint !== undefined) {
      updated.redemptionKoboPerPoint = ruleNumber(
        nextRules.redemptionKoboPerPoint,
        'redemptionKoboPerPoint',
        0,
        1000000,
      )
    }
    if (nextRules.expirationDays !== undefined) {
      updated.expirationDays = ruleNumber(
        nextRules.expirationDays,
        'expirationDays',
        1,
        36500,
      )
    }
    Object.assign(rules, updated)
    return { ...rules }
  }

  function repeatOrderPoints(totalKobo) {
    if (!Number.isSafeInteger(totalKobo) || totalKobo < 0) {
      throw new Error('The completed-order total is invalid.')
    }
    const points =
      rules.repeatOrderPoints +
      Math.floor((totalKobo * rules.pointsPerKobo) / 1000)
    if (!Number.isSafeInteger(points) || points > maximumRuleValue) {
      throw new Error('The configured repeat-order reward is too large.')
    }
    return points
  }

  function recordCompletedOrder(profileId, orderId, totalKobo) {
    validateProfile(profileId)
    if (
      typeof orderId !== 'string' ||
      orderId.length < 1 ||
      orderId.length > 120
    ) {
      throw new Error('A valid completed-order reference is required.')
    }
    if (completedOrders.some((order) => order.orderId === orderId)) return null
    const hasPreviousOrder = completedOrders.some(
      (order) => order.profileId === profileId,
    )
    const points = hasPreviousOrder ? repeatOrderPoints(totalKobo) : 0
    return commit(() => {
      completedOrders.push({ profileId, orderId })
      return points > 0
        ? makeEntry(
            profileId,
            points,
            'repeat_order',
            `Repeat-order reward for ${orderId}`,
            'system',
            new Date(
              Date.now() + rules.expirationDays * 86400000,
            ).toISOString(),
            [],
          )
        : null
    })
  }

  return {
    issue,
    adjust,
    redeem,
    expire,
    balance,
    updateRules,
    repeatOrderPoints,
    recordCompletedOrder,
  }
}
