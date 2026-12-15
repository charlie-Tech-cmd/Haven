export type CartEntry = {
  id: number
  quantity: number
  extras: string[]
  modifiers: Record<string, string>
}

export type CartAdd = (
  id: number,
  extras?: string[],
  modifiers?: Record<string, string>,
) => void

export function cartEntryKey(entry: CartEntry) {
  const extras = [...entry.extras].sort().join('|')
  const modifiers = Object.entries(entry.modifiers)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}:${value}`)
    .join('|')
  return `${entry.id}:${extras}:${modifiers}`
}
