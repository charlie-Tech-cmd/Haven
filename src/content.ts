export type CoreValue = {
  id: string
  title: string
  description: string
}

export type BrandContent = {
  mission: string
  vision: string
  story: string
  values: CoreValue[]
}

export type SitePolicies = {
  published: boolean
  ordering: string
  cancellations: string
  delivery: string
  refunds: string
  privacy: string
  feedback: string
}

export type PageMetadata = {
  title: string
  description: string
}

export type AdminSettings = {
  categories: string[]
  deliveryZones: Array<{
    id: string
    name: string
    feeKobo: number
    active: boolean
  }>
  optionalServices: {
    promotions: boolean
    giftMeals: boolean
    reservations: boolean
    catering: boolean
  }
  contact: {
    email: string
    phone: string
    address: string
    hours: string
    serviceArea: string
    whatsapp: string
  }
  socialLinks: Record<string, string>
}

export const defaultBrandContent: BrandContent = {
  mission:
    'Our mission is to serve delicious, quality meals with thoughtful service, creating satisfying food experiences that make every customer feel valued.',
  vision:
    'Our vision is to build Haven Kitchen Concept into a trusted and memorable food brand known for quality, satisfaction, hospitality, and meaningful connections with the people we serve.',
  story:
    'Haven Kitchen Concept brings thoughtful food, clear discovery and genuine hospitality together.',
  values: [
    {
      id: 'quality',
      title: 'Quality',
      description:
        'We are committed to meals prepared with care and attention to quality.',
    },
    {
      id: 'satisfaction',
      title: 'Satisfaction',
      description:
        'We strive to make every customer experience satisfying and worthwhile.',
    },
    {
      id: 'hospitality',
      title: 'Hospitality',
      description:
        'We treat customers with warmth, respect, and genuine care.',
    },
    {
      id: 'consistency',
      title: 'Consistency',
      description:
        'We aim to deliver reliable food quality and service.',
    },
    {
      id: 'integrity',
      title: 'Integrity',
      description:
        'We communicate honestly and operate responsibly.',
    },
    {
      id: 'innovation',
      title: 'Innovation',
      description:
        'We continuously improve how we prepare, serve, and connect with our customers.',
    },
    {
      id: 'community',
      title: 'Community',
      description:
        'We believe food can bring people together and contribute positively to the community.',
    },
  ],
}

export const defaultSettings: AdminSettings = {
  categories: ['Popular', 'Rice', 'Soups', 'Small chops', 'Desserts'],
  deliveryZones: [],
  optionalServices: {
    promotions: false,
    giftMeals: false,
    reservations: false,
    catering: false,
  },
  contact: {
    email: 'havenkitchenhub@gmail.com',
    phone: '07075345206',
    address: '',
    hours: '',
    serviceArea: '',
    whatsapp: '+2347075345206',
  },
  socialLinks: {
    instagram: 'https://www.instagram.com/havenkitchenhubng',
    facebook: 'https://www.facebook.com/HavenKitchenHub',
    tiktok: '',
  },
}

export const defaultSitePolicies: SitePolicies = {
  published: false,
  ordering:
    'Orders are accepted only when the ordering service confirms them. Prices and availability may change until an order is confirmed.',
  cancellations:
    'Contact Haven as soon as possible to request a cancellation. A request is not confirmed until Haven responds.',
  delivery:
    'Delivery areas, fees and timing are shown only when verified and available for the delivery address.',
  refunds:
    'Refund requests are reviewed against the payment and order status. Processing times depend on the payment provider.',
  privacy:
    'Haven should collect only information needed for a stated purpose. Customers may request access, correction or deletion where applicable. This draft must be reviewed for applicable Nigerian privacy requirements before launch.',
  feedback:
    'Feedback is used to review service quality and respond to customer concerns. Do not include payment-card or other sensitive information in feedback.',
}

export const defaultPageMetadata: Record<string, PageMetadata> = {}

export const brandContentKey = 'haven-published-brand-content'
export const settingsKey = 'haven-published-settings'
export const draftBrandContentKey = 'haven-draft-brand-content'
export const draftSettingsKey = 'haven-draft-settings'
export const draftPoliciesKey = 'haven-draft-site-policies'

export function readStored<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key)
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}

export function writeStored<T>(key: string, value: T) {
  window.localStorage.setItem(key, JSON.stringify(value))
}
