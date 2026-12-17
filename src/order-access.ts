function storageKey(orderId: string) {
  return `haven-order-access:${orderId}`
}

export function getOrderAccessToken(orderId: string) {
  return sessionStorage.getItem(storageKey(orderId)) ?? ''
}

export function saveOrderAccessToken(orderId: string, token: string) {
  sessionStorage.setItem(storageKey(orderId), token)
  sessionStorage.setItem('haven-last-order-reference', orderId)
}

export function getLastOrderReference() {
  return sessionStorage.getItem('haven-last-order-reference') ?? ''
}
