import { loadJson, saveJson } from './json-store.js'

export function createRetentionManager(catalog, { filePath } = {}) {
  const persisted = loadJson(filePath, [])
  if (!Array.isArray(persisted)) {
    throw new Error('Retention-profile storage is invalid.')
  }
  const profiles = new Map(
    persisted.map((profile) => [
      profile.profileId,
      { ...profile, rewards: [] },
    ]),
  )

  function validateProfileId(profileId) {
    if (
      typeof profileId !== 'string' ||
      profileId.length < 10 ||
      profileId.length > 100 ||
      !/^[a-zA-Z0-9_-]+$/.test(profileId)
    ) {
      throw new Error('A valid retention profile identifier is required.')
    }
  }

  function normalizeConsent(value) {
    if (typeof value !== 'boolean') {
      throw new Error('Consent selections must be true or false.')
    }
    return value
  }

  function normalizeStringList(value) {
    if (!Array.isArray(value)) return []
    return value
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20)
  }

  function saveConsent({
    profileId,
    recommendationConsent,
    rewardsConsent,
    favoriteMealIds,
    dietaryPreferences,
    allergens,
    favoriteCombinations,
  }) {
    validateProfileId(profileId)
    const storedProfile = profiles.get(profileId)
    const previousProfile = storedProfile ? structuredClone(storedProfile) : null
    const profile = previousProfile ?? {
      profileId,
      recommendationConsent: false,
      rewardsConsent: false,
      favoriteMealIds: [],
      dietaryPreferences: [],
      allergens: [],
      favoriteCombinations: [],
      rewards: [],
      joinedAt: null,
    }

    profile.recommendationConsent = normalizeConsent(recommendationConsent)
    profile.rewardsConsent = normalizeConsent(rewardsConsent)
    profile.favoriteMealIds =
      profile.recommendationConsent && Array.isArray(favoriteMealIds)
      ? favoriteMealIds
          .filter((id) => Number.isInteger(id))
          .filter((id) => catalog.some((item) => item.id === id))
          .slice(0, 20)
      : []
    profile.dietaryPreferences = profile.recommendationConsent
      ? normalizeStringList(dietaryPreferences)
      : []
    profile.allergens = profile.recommendationConsent
      ? normalizeStringList(allergens)
      : []
    profile.favoriteCombinations = profile.recommendationConsent
      ? normalizeStringList(favoriteCombinations)
      : []

    if (profile.rewardsConsent && !profile.joinedAt) {
      profile.joinedAt = new Date().toISOString()
    }
    profile.rewards = []
    if (!profile.rewardsConsent) {
      profile.joinedAt = null
      profile.rewards = []
    }
    profiles.set(profileId, profile)
    try {
      saveJson(filePath, [...profiles.values()])
    } catch (error) {
      if (previousProfile) {
        profiles.set(profileId, previousProfile)
      } else {
        profiles.delete(profileId)
      }
      throw error
    }
    return publicProfile(profile)
  }

  function publicProfile(profile) {
    return {
      profileId: profile.profileId,
      recommendationConsent: profile.recommendationConsent,
      rewardsConsent: profile.rewardsConsent,
      rewards: [],
      joinedAt: profile.joinedAt,
    }
  }

  function getProfile(profileId) {
    validateProfileId(profileId)
    const profile = profiles.get(profileId)
    return profile ? publicProfile(profile) : null
  }

  function isRewardsConsented(profileId) {
    validateProfileId(profileId)
    return Boolean(profiles.get(profileId)?.rewardsConsent)
  }

  function recommendations(profileId) {
    validateProfileId(profileId)
    const profile = profiles.get(profileId)
    if (!profile || !profile.recommendationConsent) {
      return {
        consentRequired: true,
        meals: [],
        offers: [],
      }
    }

    const explicitFavoriteIds = new Set(profile.favoriteMealIds)
    const explicitDietary = new Set(
      profile.dietaryPreferences.map((value) => value.toLowerCase()),
    )
    const explicitAllergens = new Set(
      profile.allergens.map((value) => value.toLowerCase()),
    )
    const meals = catalog
      .filter((item) => item.available)
      .filter((item) =>
        item.allergens.every(
          (allergen) =>
            !explicitAllergens.has(allergen.toLowerCase()),
        ),
      )
      .map((item) => ({
        item,
        score:
          (explicitFavoriteIds.has(item.id) ? 100 : 0) +
          (item.dietary.some((value) =>
            explicitDietary.has(value.toLowerCase()),
          )
            ? 50
            : 0),
      }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(({ item }) => item.id)

    return {
      consentRequired: false,
      meals,
      offers: [],
      reason:
        'Recommendations are based only on explicit favorites and preferences.',
    }
  }

  return {
    saveConsent,
    getProfile,
    isRewardsConsented,
    recommendations,
  }
}
