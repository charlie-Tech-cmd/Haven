import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRewardsManager } from './rewards.js'

function temporaryStore(t) {
  const directory = mkdtempSync(join(tmpdir(), 'haven-rewards-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return join(directory, 'ledger.json')
}

test('reward issuance, redemption and adjustments persist as ledger entries', (t) => {
  const filePath = temporaryStore(t)
  const manager = createRewardsManager({}, { filePath })
  manager.issue('profile-12345', 100, 'Eligible repeat order')
  manager.adjust('profile-12345', 20, 'Goodwill credit')
  manager.redeem('profile-12345', 70, 'Checkout HAV-1')
  manager.adjust('profile-12345', -10, 'Correction')

  const restored = createRewardsManager({}, { filePath })
  const result = restored.balance('profile-12345')
  assert.equal(result.balance, 40)
  assert.deepEqual(
    result.ledger.map((entry) => entry.type),
    ['issue', 'adjustment', 'redemption', 'adjustment'],
  )
  assert.equal(result.ledger[2].points, -70)
  assert.equal(result.ledger[2].allocations[0].points, 70)
  assert.equal(result.ledger[3].actor, 'admin')
})

test('expiration records a debit event and does not expire twice', (t) => {
  const filePath = temporaryStore(t)
  const manager = createRewardsManager({}, { filePath })
  manager.issue('profile-12345', 50, 'Expiring credit')

  const stored = JSON.parse(readFileSync(filePath, 'utf8'))
  stored.ledger[0].expiresAt = '2000-01-01T00:00:00.000Z'
  writeFileSync(filePath, JSON.stringify(stored))

  const restored = createRewardsManager({}, { filePath })
  assert.equal(restored.balance('profile-12345').balance, 0)
  const ledger = restored.balance('profile-12345').ledger
  assert.equal(ledger.filter((entry) => entry.type === 'expiration').length, 1)
  assert.equal(ledger.at(-1).points, -50)
  assert.equal(restored.expire('profile-12345'), 0)
})

test('repeat-order points are issued only after a prior completed order', () => {
  const manager = createRewardsManager({
    repeatOrderPoints: 10,
    pointsPerKobo: 1,
    expirationDays: 30,
  })

  assert.equal(
    manager.recordCompletedOrder('profile-12345', 'HAV-FIRST', 10000),
    null,
  )
  const reward = manager.recordCompletedOrder(
    'profile-12345',
    'HAV-SECOND',
    10000,
  )
  assert.equal(reward.points, 20)
  assert.equal(manager.recordCompletedOrder('profile-12345', 'HAV-SECOND', 10000), null)
  assert.equal(manager.balance('profile-12345').balance, 20)
})

test('invalid reward rules and insufficient redemption are rejected', () => {
  const manager = createRewardsManager()
  assert.throws(
    () => manager.updateRules({ expirationDays: 0 }),
    /invalid/i,
  )
  assert.throws(
    () => manager.redeem('profile-12345', 1, 'Checkout'),
    /insufficient/i,
  )
})
