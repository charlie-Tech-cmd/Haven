import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { CartEntry } from './cart'
import type { CustomerProfile, MenuItem } from './experience'
import { getOrderAccessToken, saveOrderAccessToken } from './order-access'

type CheckoutConfig = {
  deliveryEnabled: boolean
  deliveryZones: Array<{
    id: string
    name: string
    feeKobo: number
  }>
  pickupEnabled: boolean
  scheduledEnabled: boolean
  tableEnabled: boolean
  rewardsEnabled: boolean
  rewardRules: {
    redemptionKoboPerPoint: number
  }
  paymentMethods: Array<{
    id: string
    label: string
    type: 'cash' | 'provider'
    providerMethod?: string
  }>
}

type QuoteLine = {
  itemId: number
  name: string
  quantity: number
  extras: string[]
  modifiers: Record<string, string>
  lineTotalKobo: number
}

type CheckoutQuote = {
  items: QuoteLine[]
  subtotalKobo: number
  discountKobo: number
  rewardDiscountKobo: number
  rewardPoints: number
  deliveryFeeKobo: number
  serviceFeeKobo: number
  totalKobo: number
  discountCode: string | null
}

function retentionProfileId() {
  const value = JSON.parse(
    localStorage.getItem('haven-retention-profile-id') ?? '""',
  )
  return typeof value === 'string' ? value : ''
}

function checkoutIdempotencyKey() {
  const storageKey = 'haven-checkout-idempotency-key'
  const existing = sessionStorage.getItem(storageKey)
  if (existing && /^[a-f0-9-]{36}$/i.test(existing)) return existing
  const key = crypto.randomUUID()
  sessionStorage.setItem(storageKey, key)
  return key
}

type OrderResult = {
  orderId: string
  trackingToken: string
  status: string
  paymentStatus: string
  quote: CheckoutQuote
  payment: {
    reference: string
    authorizationUrl: string
  }
}

function checkoutAttributionSource() {
  if (new URLSearchParams(window.location.search).get('campaign')) {
    return 'qr'
  }
  const referrer = document.referrer.toLowerCase()
  if (
    referrer.includes('google.') ||
    referrer.includes('bing.') ||
    referrer.includes('duckduckgo.') ||
    referrer.includes('yahoo.')
  ) {
    return 'organic_search'
  }
  return 'direct'
}

function formatNaira(priceKobo: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(priceKobo / 100)
}

export function CheckoutPage({
  cart,
  menuItems,
  customer,
  onClear,
  onOrderCreated,
}: {
  cart: CartEntry[]
  menuItems: MenuItem[]
  customer: CustomerProfile
  onClear: () => void
  onOrderCreated: (order: OrderResult) => void
}) {
  const [config, setConfig] = useState<CheckoutConfig | null>(null)
  const [configError, setConfigError] = useState('')
  const [quote, setQuote] = useState<CheckoutQuote | null>(null)
  const [quoteKey, setQuoteKey] = useState('')
  const [quoteError, setQuoteError] = useState('')
  const [quoteErrorKey, setQuoteErrorKey] = useState('')
  const tableParam = useMemo(
    () => new URLSearchParams(window.location.search).get('table'),
    [],
  )
  const [fulfillment, setFulfillment] = useState<
    'delivery' | 'pickup' | 'table'
  >(tableParam ? 'table' : 'delivery')
  const [tableId, setTableId] = useState(tableParam ?? '')
  const [deliveryZoneId, setDeliveryZoneId] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [discountInput, setDiscountInput] = useState('')
  const [discountCode, setDiscountCode] = useState('')
  const [rewardPoints, setRewardPoints] = useState('0')
  const [rewardsBalance, setRewardsBalance] = useState<number | null>(null)
  const [name, setName] = useState(customer.name)
  const [email, setEmail] = useState(customer.email)
  const [phone, setPhone] = useState(customer.phone)
  const [address, setAddress] = useState(customer.addresses[0] ?? '')
  const [notes, setNotes] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null)
  const [serverStatus, setServerStatus] = useState<{
    orderId: string
    status: string
    paymentStatus: string
    trackingToken: string
  } | null>(null)
  const [idempotencyKey] = useState(checkoutIdempotencyKey)
  const paymentParams = useMemo(
    () => new URLSearchParams(window.location.search),
    [],
  )
  const returnedOrderId = paymentParams.get('order')
  const returnedPaymentStatus = paymentParams.get('payment')
  const returnedTrackingToken = useMemo(
    () =>
      returnedOrderId ? getOrderAccessToken(returnedOrderId) : '',
    [returnedOrderId],
  )
  const paymentQueryFailed = returnedPaymentStatus === 'failed'

  const requestItems = useMemo(
    () =>
      cart.map((entry) => ({
        id: entry.id,
        quantity: entry.quantity,
        extras: entry.extras,
        modifiers: entry.modifiers,
      })),
    [cart],
  )
  const currentQuoteKey = JSON.stringify({
    items: requestItems,
    fulfillment,
    scheduledAt,
    tableId,
    deliveryZoneId,
    discountCode,
    rewardPoints: Number(rewardPoints) || 0,
    rewardProfileId: retentionProfileId(),
  })
  const quoteIsCurrent = quote !== null && quoteKey === currentQuoteKey
  const currentQuoteError =
    quoteErrorKey === currentQuoteKey ? quoteError : ''
  const quoteLoading = Boolean(
    config && cart.length > 0 && !quoteIsCurrent && !currentQuoteError,
  )

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/checkout/config', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('Checkout settings could not be loaded.')
        }
        return (await response.json()) as CheckoutConfig
      })
      .then((nextConfig) => {
        setConfig(nextConfig)
        setDeliveryZoneId(nextConfig.deliveryZones[0]?.id ?? '')
        setPaymentMethod(nextConfig.paymentMethods[0]?.id ?? '')
        if (!nextConfig.deliveryEnabled && nextConfig.pickupEnabled) {
          setFulfillment('pickup')
        }
        if (nextConfig.tableEnabled && tableParam) {
          setFulfillment('table')
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setConfigError(
          error instanceof Error
            ? error.message
            : 'Checkout settings could not be loaded.',
        )
      })
    return () => controller.abort()
  }, [tableParam])

  useEffect(() => {
    if (!config?.rewardsEnabled) return
    const profileId = retentionProfileId()
    if (!profileId) return
    const controller = new AbortController()
    fetch(`/api/rewards/balance?profileId=${encodeURIComponent(profileId)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 403 || response.status === 404) return null
        const result = (await response.json()) as {
          error?: string
          balance?: { balance: number }
        }
        if (!response.ok || !result.balance) {
          throw new Error(result.error ?? 'Rewards balance could not be loaded.')
        }
        return result.balance.balance
      })
      .then((balance) => {
        if (balance !== null) setRewardsBalance(balance)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setOrderError(
          error instanceof Error
            ? error.message
            : 'Rewards balance could not be loaded.',
        )
      })
    return () => controller.abort()
  }, [config?.rewardsEnabled])

  useEffect(() => {
    const orderId = returnedOrderId
    const trackingToken = returnedTrackingToken
    if (!orderId || returnedPaymentStatus !== 'verified' || !trackingToken) return
    const controller = new AbortController()
    fetch(`/api/payments/status/${encodeURIComponent(orderId)}`, {
      headers: { 'X-Haven-Order-Token': trackingToken },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('Payment status could not be verified.')
        }
        return (await response.json()) as {
          orderId: string
          status: string
          paymentStatus: string
        }
      })
      .then((status) => setServerStatus({ ...status, trackingToken }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setOrderError(
          error instanceof Error
            ? error.message
            : 'Payment status could not be verified.',
        )
      })
    return () => controller.abort()
  }, [returnedOrderId, returnedPaymentStatus, returnedTrackingToken])

  useEffect(() => {
    if (!config || cart.length === 0) {
      return
    }
    const controller = new AbortController()
    const requestKey = currentQuoteKey
    fetch('/api/checkout/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        items: requestItems,
        fulfillment: {
          type: fulfillment,
          scheduledAt: scheduledAt || null,
          tableId: fulfillment === 'table' ? tableId : undefined,
          deliveryZoneId:
            fulfillment === 'delivery' ? deliveryZoneId || undefined : undefined,
        },
        discountCode,
        rewardPoints: Number(rewardPoints) || 0,
        rewardProfileId: retentionProfileId() || undefined,
        attribution: {
          source: checkoutAttributionSource(),
        },
      }),
    })
      .then(async (response) => {
        const result = (await response.json()) as {
          error?: string
          quote?: CheckoutQuote
        }
        if (!response.ok) {
          throw new Error(result.error ?? 'The checkout total could not be calculated.')
        }
        if (!result.quote) {
          throw new Error('The checkout total was not returned.')
        }
        setQuote(result.quote)
        setQuoteKey(requestKey)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setQuote(null)
        setQuoteError(
          error instanceof Error
            ? error.message
            : 'The checkout total could not be calculated.',
        )
        setQuoteErrorKey(requestKey)
      })
    return () => controller.abort()
  }, [
    cart.length,
    config,
    currentQuoteKey,
    discountCode,
    fulfillment,
    requestItems,
    rewardPoints,
    scheduledAt,
    tableId,
    deliveryZoneId,
  ])

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!quoteIsCurrent || !quote || !config) return
    if (!navigator.onLine) {
      setOrderError('You are offline. No order has been submitted. Reconnect and try again.')
      return
    }
    setSubmitting(true)
    setOrderError('')
    setOrderResult(null)
    try {
      const response = await fetch('/api/checkout/order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          items: requestItems,
          fulfillment: {
            type: fulfillment,
            scheduledAt: scheduledAt || null,
            tableId: fulfillment === 'table' ? tableId : undefined,
            deliveryZoneId:
              fulfillment === 'delivery' ? deliveryZoneId || undefined : undefined,
          },
          discountCode,
          rewardPoints: Number(rewardPoints) || 0,
          customer: {
            name,
            email,
            phone,
            address,
            notes,
            paymentMethod,
          },
          rewardProfileId: retentionProfileId() || undefined,
        }),
      })
      const result = (await response.json()) as {
        error?: string
        order?: Omit<OrderResult, 'trackingToken'>
        trackingToken?: string
      }
      if (!response.ok || !result.order || !result.trackingToken) {
        throw new Error(result.error ?? 'The order could not be submitted.')
      }
      const order = { ...result.order, trackingToken: result.trackingToken }
      saveOrderAccessToken(order.orderId, order.trackingToken)
      sessionStorage.removeItem('haven-checkout-idempotency-key')
      onOrderCreated(order)
      if (order.payment.authorizationUrl) {
        window.location.assign(order.payment.authorizationUrl)
        return
      }
      setOrderResult(order)
      onClear()
    } catch (error: unknown) {
      setOrderError(
        error instanceof Error
          ? error.message
          : 'The order could not be submitted.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (
    returnedPaymentStatus === 'verified' &&
    returnedOrderId &&
    !returnedTrackingToken
  ) {
    return (
      <section className="order-confirmation">
        <span className="section-kicker">Order status unavailable</span>
        <h1>We need your private tracking code.</h1>
        <p>
          This browser no longer has the order access code. Use the private
          tracking code from your order confirmation to check the status.
        </p>
      </section>
    )
  }

  if (cart.length === 0 && !orderResult) {
    return (
      <section className="checkout-empty">
        <span>H</span>
        <h1>Your basket is empty.</h1>
        <p>Add a meal from the menu before starting checkout.</p>
      </section>
    )
  }

  if (orderResult) {
    return (
      <section className="order-confirmation">
        <img
          className="brand-logo order-confirmation-logo"
          src="/haven-logo.svg"
          alt="Haven Kitchen Concept"
        />
        <span className="section-kicker">Order received</span>
        <h1>Thank you, {name || 'Haven customer'}.</h1>
        <p>
          Order <strong>{orderResult.orderId}</strong> has been received.
          Payment status is <strong>{orderResult.paymentStatus}</strong>.
        </p>
        <p>
          Private order-tracking code: <code>{orderResult.trackingToken}</code>.
          Keep it secret; it is required with your order reference.
        </p>
        <div>
          <span>Final total</span>
          <strong>{formatNaira(orderResult.quote.totalKobo)}</strong>
        </div>
      </section>
    )
  }

  if (serverStatus) {
    return (
      <section className="order-confirmation">
        <span className="section-kicker">Server payment status</span>
        <h1>{serverStatus.paymentStatus === 'paid' ? 'Payment verified.' : 'Payment pending.'}</h1>
        <p>
          Order <strong>{serverStatus.orderId}</strong> is{' '}
          <strong>{serverStatus.paymentStatus}</strong>. This status was
          retrieved from the Haven server, not from a success page.
        </p>
        <p>
          Private order-tracking code: <code>{serverStatus.trackingToken}</code>.
          Keep it secret; it is required with your order reference.
        </p>
      </section>
    )
  }

  if (paymentQueryFailed) {
    return (
      <section className="order-confirmation">
        <span className="section-kicker">Payment not verified</span>
        <h1>We could not verify this payment.</h1>
        <p>
          The Haven server did not confirm payment. Check the order status
          before attempting another payment.
        </p>
      </section>
    )
  }

  return (
    <section className="checkout-section">
      <div className="checkout-heading">
        <span className="section-kicker">Secure checkout</span>
        <h1>Review and confirm your Haven order.</h1>
        <p>
          Prices, availability, discounts and charges are checked by the Haven
          server before an order is accepted.
        </p>
      </div>

      {configError && <p className="checkout-error" role="alert">{configError}</p>}

      <form className="checkout-layout" onSubmit={submitOrder}>
        <div className="checkout-form">
          <fieldset>
            <legend>Service</legend>
            <div className="fulfillment-options">
              {config?.deliveryEnabled && (
                <label>
                  <input
                    type="radio"
                    name="fulfillment"
                    checked={fulfillment === 'delivery'}
                    onChange={() => setFulfillment('delivery')}
                  />
                  Delivery
                </label>
              )}
              {config?.pickupEnabled && (
                <label>
                  <input
                    type="radio"
                    name="fulfillment"
                    checked={fulfillment === 'pickup'}
                    onChange={() => setFulfillment('pickup')}
                  />
                  Pickup
                </label>
              )}
              {config?.tableEnabled && (
                <label>
                  <input
                    type="radio"
                    name="fulfillment"
                    checked={fulfillment === 'table'}
                    onChange={() => setFulfillment('table')}
                  />
                  Table order
                </label>
              )}
            </div>
            {fulfillment === 'delivery' &&
              config &&
              config.deliveryZones.length > 0 && (
              <label>
                Delivery zone
                <select
                  value={deliveryZoneId}
                  onChange={(event) => setDeliveryZoneId(event.target.value)}
                  required
                >
                  {config.deliveryZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name} — {formatNaira(zone.feeKobo)}
                    </option>
                  ))}
                </select>
                <small>Choose the area that matches your delivery address.</small>
              </label>
            )}
            {config?.scheduledEnabled && (
              <label>
                Schedule for later
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(event) => setScheduledAt(event.target.value)}
                />
                <small>Leave blank for the earliest available time.</small>
              </label>
            )}
            {fulfillment === 'table' && (
              <label>
                Table identifier
                <input
                  value={tableId}
                  onChange={(event) => setTableId(event.target.value)}
                  required
                />
              </label>
            )}
          </fieldset>

          <fieldset>
            <legend>Customer information</legend>
            <div className="checkout-fields">
              <label>
                Full name
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>
              <label>
                Phone number
                <input
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={19}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="080… or +234…"
                  required
                />
                <small>Enter a local Nigerian number or an international-format number.</small>
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              {fulfillment === 'delivery' && (
                <label className="wide-field">
                  Delivery address, area and nearest landmark
                  <textarea
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    placeholder="Street or estate, area, and a nearby landmark"
                    required
                  />
                </label>
              )}
              <label className="wide-field">
                Order notes
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Optional preparation or access notes"
                />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Payment method</legend>
            <div className="payment-options">
              {config?.paymentMethods.map((method) => (
                <label key={method.id}>
                  <input
                    type="radio"
                    name="payment"
                    value={method.id}
                    checked={paymentMethod === method.id}
                    onChange={() => setPaymentMethod(method.id)}
                    required
                  />
                  {method.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Discount</legend>
            <div className="discount-row">
              <input
                value={discountInput}
                onChange={(event) => setDiscountInput(event.target.value)}
                placeholder="Discount code"
              />
              <button
                type="button"
                onClick={() => setDiscountCode(discountInput.trim().toUpperCase())}
              >
                Apply
              </button>
            </div>
          </fieldset>

          {rewardsBalance !== null &&
            rewardsBalance > 0 &&
            (config?.rewardRules.redemptionKoboPerPoint ?? 0) > 0 && (
              <fieldset>
                <legend>Haven Rewards</legend>
                <label>
                  Points to use ({rewardsBalance} available)
                  <input
                    type="number"
                    min="0"
                    max={rewardsBalance}
                    step="1"
                    value={rewardPoints}
                    onChange={(event) => setRewardPoints(event.target.value)}
                  />
                </label>
                <small>
                  {formatNaira(
                    config?.rewardRules.redemptionKoboPerPoint ?? 0,
                  )} off
                  per point. Your balance is checked again when ordering.
                </small>
              </fieldset>
            )}
        </div>

        <aside className="checkout-summary">
          <h2>Your order</h2>
          {quoteLoading && <p>Checking prices and availability…</p>}
          {currentQuoteError && <p className="checkout-error" role="alert">{currentQuoteError}</p>}
          {quoteIsCurrent && quote && (
            <>
              <div className="checkout-lines">
                {quote.items.map((line) => (
                  <div className="checkout-line" key={`${line.itemId}-${line.extras.join('-')}`}>
                    <div>
                      <strong>{line.name}</strong>
                      <span>Quantity: {line.quantity}</span>
                      {line.extras.length > 0 && (
                        <small>
                          Extras: {line.extras
                            .map((extraId) => {
                              const item = menuItems.find(
                                (candidate) => candidate.id === line.itemId,
                              )
                              return item?.extras.find(
                                (extra) => extra.id === extraId,
                              )?.name
                            })
                            .filter(Boolean)
                            .join(', ')}
                        </small>
                      )}
                      {Object.entries(line.modifiers).length > 0 && (
                        <small>
                          {Object.entries(line.modifiers)
                            .map(([key, value]) => `${key}: ${value}`)
                            .join(' · ')}
                        </small>
                      )}
                    </div>
                    <strong>{formatNaira(line.lineTotalKobo)}</strong>
                  </div>
                ))}
              </div>
              <dl className="checkout-totals">
                <div>
                  <dt>Subtotal</dt>
                  <dd>{formatNaira(quote.subtotalKobo)}</dd>
                </div>
                <div>
                  <dt>Discount</dt>
                  <dd>
                    {quote.discountCode
                      ? `-${formatNaira(quote.discountKobo)}`
                      : formatNaira(0)}
                  </dd>
                </div>
                {quote.rewardDiscountKobo > 0 && (
                  <div>
                    <dt>Rewards ({quote.rewardPoints} points)</dt>
                    <dd>-{formatNaira(quote.rewardDiscountKobo)}</dd>
                  </div>
                )}
                <div>
                  <dt>{fulfillment === 'delivery' ? 'Delivery fee' : 'Pickup fee'}</dt>
                  <dd>{formatNaira(quote.deliveryFeeKobo)}</dd>
                </div>
                <div>
                  <dt>Service fee</dt>
                  <dd>{formatNaira(quote.serviceFeeKobo)}</dd>
                </div>
                <div className="final-total">
                  <dt>Final total</dt>
                  <dd>{formatNaira(quote.totalKobo)}</dd>
                </div>
              </dl>
            </>
          )}
          {orderError && <p className="checkout-error" role="alert">{orderError}</p>}
          <button
            className="primary-button checkout-confirm"
            type="submit"
            disabled={!quoteIsCurrent || quoteLoading || submitting}
          >
            {submitting ? 'Submitting…' : 'Confirm order'}
          </button>
          <small className="checkout-disclaimer">
            Your order is validated by the server. No payment is processed by
            this frontend.
          </small>
        </aside>
      </form>
    </section>
  )
}
