import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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

test('withdrawing recommendation consent removes optional preference data', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'haven-consent-withdrawal-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const filePath = join(directory, 'profiles.json')
  const manager = createRetentionManager(catalog, { filePath })
  const preferences = {
    profileId: 'profile-12345',
    recommendationConsent: true,
    rewardsConsent: false,
    favoriteMealIds: [1],
    dietaryPreferences: ['Vegetarian'],
    allergens: ['Gluten'],
    favoriteCombinations: ['meal-1+meal-2'],
  }
  manager.saveConsent(preferences)
  manager.saveConsent({
    ...preferences,
    recommendationConsent: false,
  })

  const persisted = readFileSync(filePath, 'utf8')
  const restored = createRetentionManager(catalog, { filePath })

  assert.equal(persisted.includes('Vegetarian'), false)
  assert.equal(persisted.includes('Gluten'), false)
  assert.equal(persisted.includes('meal-1+meal-2'), false)
  assert.deepEqual(restored.recommendations('profile-12345'), {
    consentRequired: true,
    meals: [],
    offers: [],
  })
})
