export type MenuExtra = {
  id: string
  name: string
  priceKobo: number
}

export type MenuModifier = {
  id: string
  name: string
  options: string[]
}

export type MenuItem = {
  id: number
  slug: string
  name: string
  description: string
  category: string
  priceKobo: number
  available: boolean
  image: string
  featured?: boolean
  portion: string
  ingredients: string[]
  allergens: string[]
  dietary: string[]
  preparationMinutes: number | null
  popularity: number
  extras: MenuExtra[]
  modifiers: MenuModifier[]
  suggestedItemIds: number[]
  bundle?: boolean
}

export type HavenMoment = {
  id: string
  title: string
  description: string
  active: boolean
  itemIds: number[]
  suggestedExtraIds: string[]
  scheduledService: boolean
}

export type CustomerProfile = {
  name: string
  email: string
  phone: string
  addresses: string[]
  favoriteMealIds: number[]
  dietaryPreferences: string[]
  allergens: string[]
  spiceLevel: 'Not set' | 'Mild' | 'Medium' | 'Hot'
  previousOrders: CustomerOrder[]
  favoriteCombinations: string[]
  rewards: string[]
  eligibleOffers: string[]
  recommendationConsent: boolean
  rewardsConsent: boolean
}

export type CustomerOrder = {
  id: string
  itemIds: number[]
}

export const defaultMenuItems: MenuItem[] = [
  {
    id: 1,
    slug: 'smoky-party-jollof',
    name: 'Smoky party jollof',
    description:
      'Long-grain rice, rich pepper sauce, herbs and your choice of protein.',
    category: 'Rice',
    priceKobo: 480000,
    available: true,
    image:
      'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=1000&q=85',
    featured: true,
    portion: 'Single portion',
    ingredients: ['Long-grain rice', 'Tomato', 'Pepper', 'Onion', 'Herbs'],
    allergens: [],
    dietary: ['Halal-friendly'],
    preparationMinutes: 25,
    popularity: 95,
    extras: [
      { id: 'chicken', name: 'Grilled chicken', priceKobo: 180000 },
      { id: 'plantain', name: 'Fried plantain', priceKobo: 90000 },
    ],
    modifiers: [
      { id: 'spice', name: 'Spice level', options: ['Mild', 'Medium', 'Hot'] },
    ],
    suggestedItemIds: [4, 6],
  },
  {
    id: 2,
    slug: 'sunday-rice-table',
    name: 'Sunday rice table',
    description:
      'Jollof, fried rice, plantain, salad and grilled chicken for sharing.',
    category: 'Rice',
    priceKobo: 1250000,
    available: true,
    image:
      'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=1000&q=85',
    featured: true,
    portion: 'Family portion',
    ingredients: ['Rice', 'Chicken', 'Plantain', 'Vegetables', 'Salad'],
    allergens: [],
    dietary: ['Family-friendly'],
    preparationMinutes: 45,
    popularity: 88,
    extras: [
      { id: 'extra-chicken', name: 'Extra chicken', priceKobo: 250000 },
      { id: 'extra-rice', name: 'Extra rice', priceKobo: 120000 },
    ],
    modifiers: [
      { id: 'serves', name: 'Serves', options: ['4 people', '6 people'] },
    ],
    suggestedItemIds: [5, 6],
  },
  {
    id: 3,
    slug: 'egusi-pounded-yam',
    name: 'Egusi & pounded yam',
    description:
      'A comforting bowl of egusi, tender meat and smooth pounded yam.',
    category: 'Soups',
    priceKobo: 620000,
    available: true,
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85',
    featured: true,
    portion: 'Single portion',
    ingredients: ['Egusi', 'Pounded yam', 'Meat', 'Spinach', 'Seasoning'],
    allergens: ['Seeds'],
    dietary: ['Comfort food'],
    preparationMinutes: 35,
    popularity: 82,
    extras: [
      { id: 'extra-meat', name: 'Extra meat', priceKobo: 200000 },
    ],
    modifiers: [
      { id: 'swallow', name: 'Swallow', options: ['Pounded yam', 'Eba'] },
    ],
    suggestedItemIds: [6],
  },
  {
    id: 4,
    slug: 'office-lunch-box',
    name: 'Office lunch box',
    description:
      'A balanced rice meal, grilled protein and a fresh seasonal side.',
    category: 'Popular',
    priceKobo: 540000,
    available: true,
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85',
    portion: 'Single portion',
    ingredients: ['Rice', 'Grilled protein', 'Vegetables'],
    allergens: [],
    dietary: ['Balanced'],
    preparationMinutes: 20,
    popularity: 91,
    extras: [
      { id: 'drink', name: 'Soft drink', priceKobo: 50000 },
    ],
    modifiers: [
      { id: 'protein', name: 'Protein', options: ['Chicken', 'Fish'] },
    ],
    suggestedItemIds: [1, 6],
  },
  {
    id: 5,
    slug: 'celebration-small-chops',
    name: 'Celebration small chops',
    description:
      'A colourful selection of puff-puff, samosas and spring rolls.',
    category: 'Small chops',
    priceKobo: 850000,
    available: true,
    image:
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=1000&q=85',
    portion: 'Celebration tray',
    ingredients: ['Flour', 'Vegetables', 'Chicken', 'Spices'],
    allergens: ['Gluten'],
    dietary: ['Celebration'],
    preparationMinutes: 40,
    popularity: 86,
    extras: [
      { id: 'extra-tray', name: 'Extra tray', priceKobo: 850000 },
    ],
    modifiers: [
      { id: 'mix', name: 'Tray mix', options: ['Classic', 'Vegetarian'] },
    ],
    suggestedItemIds: [2, 6],
  },
  {
    id: 6,
    slug: 'chocolate-celebration-slice',
    name: 'Chocolate celebration slice',
    description:
      'Deep chocolate sponge with silky ganache and a warm vanilla finish.',
    category: 'Desserts',
    priceKobo: 390000,
    available: true,
    image:
      'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1000&q=85',
    portion: 'Single slice',
    ingredients: ['Chocolate', 'Flour', 'Egg', 'Butter', 'Cream'],
    allergens: ['Gluten', 'Egg', 'Milk'],
    dietary: ['Vegetarian'],
    preparationMinutes: 15,
    popularity: 78,
    extras: [],
    modifiers: [],
    suggestedItemIds: [1, 3],
  },
]

export const defaultMoments: HavenMoment[] = [
  {
    id: 'family-meal',
    title: 'Family Meal',
    description: 'Generous portions and combinations for everyone to share.',
    active: true,
    itemIds: [2, 5],
    suggestedExtraIds: ['extra-rice', 'extra-chicken'],
    scheduledService: true,
  },
  {
    id: 'quick-lunch',
    title: 'Quick Lunch',
    description: 'A balanced meal ready to keep your day moving.',
    active: true,
    itemIds: [4, 1],
    suggestedExtraIds: ['drink'],
    scheduledService: false,
  },
  {
    id: 'date-night',
    title: 'Date Night',
    description: 'A thoughtful pairing for a relaxed evening together.',
    active: true,
    itemIds: [1, 6],
    suggestedExtraIds: ['plantain'],
    scheduledService: true,
  },
  {
    id: 'celebration',
    title: 'Celebration',
    description: 'Colourful trays and favourites for memorable occasions.',
    active: true,
    itemIds: [5, 2, 6],
    suggestedExtraIds: ['extra-tray'],
    scheduledService: true,
  },
  {
    id: 'office-meal',
    title: 'Office Meal',
    description: 'Multiple individual meals for teams and scheduled pickup.',
    active: true,
    itemIds: [4, 1],
    suggestedExtraIds: ['drink'],
    scheduledService: true,
  },
  {
    id: 'comfort-meal',
    title: 'Comfort Meal',
    description: 'Familiar, warming food for a slower moment.',
    active: true,
    itemIds: [3, 6],
    suggestedExtraIds: ['extra-meat'],
    scheduledService: false,
  },
  {
    id: 'send-someone-a-meal',
    title: 'Send Someone a Meal',
    description: 'A delicious way to send care, comfort and joy.',
    active: true,
    itemIds: [1, 3, 6],
    suggestedExtraIds: ['plantain'],
    scheduledService: true,
  },
]

export const defaultCustomerProfile: CustomerProfile = {
  name: '',
  email: '',
  phone: '',
  addresses: [],
  favoriteMealIds: [],
  dietaryPreferences: [],
  allergens: [],
  spiceLevel: 'Not set',
  previousOrders: [],
  favoriteCombinations: [],
  rewards: [],
  eligibleOffers: [],
  recommendationConsent: false,
  rewardsConsent: false,
}

export const menuKey = 'haven-published-menu'
export const momentsKey = 'haven-published-moments'
export const customerKey = 'haven-customer-profile'
export const favoritesKey = 'haven-favorite-meals'
export const recentKey = 'haven-recent-orders'
