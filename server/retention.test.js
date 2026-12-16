import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRetentionManager } from './retention.js'

const catalog = [
  {
    id: 1,
    available: true,
    allergens: [],
    dietary: ['Vegetarian'],
  },
  {
    id: 2,
    available: true,
    allergens: ['Gluten'],
    dietary: ['Vegetarian'],
  },
]

test('retention recommendations require explicit consent', () => {
  const manager = createRetentionManager(catalog)
  assert.deepEqual(manager.recommendations('profile-12345'), {
    consentRequired: true,
    meals: [],
    offers: [],
  })
})

test('retention recommendations use explicit favorites and avoid allergens', () => {
  const manager = createRetentionManager(catalog)
  manager.saveConsent({
    profileId: 'profile-12345',
    recommendationConsent: true,
    rewardsConsent: false,
    favoriteMealIds: [1],
    dietaryPreferences: ['Vegetarian'],
    allergens: ['Gluten'],
    favoriteCombinations: [],
  })
  const result = manager.recommendations('profile-12345')
  assert.deepEqual(result.meals, [1])
  assert.equal(result.consentRequired, false)
})

test('rewards participation is opt-in and removable', () => {
  const manager = createRetentionManager(catalog)
  const joined = manager.saveConsent({
    profileId: 'profile-12345',
    recommendationConsent: false,
    rewardsConsent: true,
    favoriteMealIds: [],
    dietaryPreferences: [],
    allergens: [],
    favoriteCombinations: [],
  })
  assert.equal(joined.rewardsConsent, true)
  assert.equal(joined.rewards.length, 0)
  assert.ok(joined.joinedAt)
  const removed = manager.saveConsent({
    profileId: 'profile-12345',
    recommendationConsent: false,
    rewardsConsent: false,
    favoriteMealIds: [],
    dietaryPreferences: [],
    allergens: [],
    favoriteCombinations: [],
  })
  assert.equal(removed.rewardsConsent, false)
  assert.deepEqual(removed.rewards, [])
})

test('rewards consent persists without creating an offer or balance', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'haven-consent-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const filePath = join(directory, 'profiles.json')
  const manager = createRetentionManager(catalog, { filePath })
  manager.saveConsent({
    profileId: 'profile-12345',
    recommendationConsent: false,
    rewardsConsent: true,
    favoriteMealIds: [],
    dietaryPreferences: [],
    allergens: [],
    favoriteCombinations: [],
  })

  const restored = createRetentionManager(catalog, { filePath })
  const profile = restored.getProfile('profile-12345')
  assert.equal(profile.rewardsConsent, true)
  assert.deepEqual(profile.rewards, [])
})
