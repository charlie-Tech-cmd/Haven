import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

type AdminSession = {
  isOwner: boolean
  permissions: string[]
  staffId: string | null
}

type Order = {
  orderId: string
  createdAt: string
  status: string
  paymentStatus: string
  paymentMethod: string
  fulfillment: { type: string }
  customer: { name: string; email: string; phone: string; address?: string }
  items: Array<{
    name: string
    quantity: number
    extras: string[]
    modifiers: string[]
    lineTotalKobo: number
  }>
  notes: string
  quote: {
    subtotalKobo: number
    discountKobo: number
    rewardDiscountKobo: number
    deliveryFeeKobo: number
    serviceFeeKobo: number
    totalKobo: number
  }
}

type InventoryItem = {
  id: string
  name: string
  unit: string
  supplier: string
  stockQuantity: number
  lowStockThreshold: number
  lowStock: boolean
  recipe: Array<{ itemId: number; quantityPerServing: number }>
}

type Promotion = {
  id: string
  title: string
  description: string
  code: string
  percent: number
  destination: string
  startAt: string | null
  endAt: string | null
  active: boolean
}

type Feedback = {
  id: string
  name: string
  email: string
  feedback: string
  campaign?: string
  status: 'new' | 'reviewed' | 'resolved'
  receivedAt: string
}

type StaffAccount = {
  id: string
  name: string
  permissions: string[]
  createdAt: string
  revokedAt: string | null
}

type Overview = {
  orders: number
  fulfilledOrders: number
  averageOrderValueKobo: number
  grossSalesKobo: number
  netSalesKobo: number
  cancellations: number
  lowStockItems: number
  newFeedback: number
}

type AnalyticsReport = {
  orders: number
  fulfilledOrders: number
  averageOrderValueKobo: number
  grossSalesKobo: number
  discountsKobo: number
  feesKobo: number
  refundsKobo: number
  netSalesKobo: number
  netCollectedKobo: number
  popularItems: Array<{
    itemId: number
    name: string
    quantity: number
    salesKobo: number
  }>
  repeatCustomers: number
  payments: Record<
    string,
    {
      orderCount: number
      paidKobo: number
      pendingKobo: number
      refundedKobo: number
    }
  >
  cancellations: number
  rejectedOrders: number
  feedback: {
    received: number
    new: number
    reviewed: number
    resolved: number
  }
  havenMoments: Array<{ id: string; title: string; views: number }>
  qrCampaigns: Array<{
    id: string
    label: string
    uniqueVisitors: number
    completedOrders: number
    attributedSalesKobo: number
  }>
  organicSearch: {
    landingVisits: number
    menuViews: number
    completedOrders: number
    conversionRatePercent: number
  }
  events: {
    total: number
    organicLanding: number
    menuViews: number
    momentViews: number
    addToCart: number
  }
}

type ModuleId =
  | 'overview'
  | 'orders'
  | 'menu'
  | 'categories'
  | 'customers'
  | 'moments'
  | 'promotions'
  | 'qr'
  | 'seo'
  | 'payments'
  | 'feedback'
  | 'rewards'
  | 'inventory'
  | 'analytics'
  | 'reservations'
  | 'staff'
  | 'settings'

const modules: Array<{
  id: ModuleId
  label: string
  permission: string
}> = [
  { id: 'overview', label: 'Overview', permission: 'overview' },
  { id: 'orders', label: 'Orders', permission: 'orders' },
  { id: 'menu', label: 'Menu', permission: 'menu' },
  { id: 'categories', label: 'Categories', permission: 'settings' },
  { id: 'customers', label: 'Customers', permission: 'customers' },
  { id: 'moments', label: 'Haven Moments', permission: 'moments' },
  { id: 'promotions', label: 'Promotions', permission: 'promotions' },
  { id: 'qr', label: 'QR Management', permission: 'qr' },
  { id: 'seo', label: 'SEO & Brand Content', permission: 'seo' },
  { id: 'payments', label: 'Payments', permission: 'payments' },
  { id: 'feedback', label: 'Feedback', permission: 'feedback' },
  { id: 'rewards', label: 'Rewards', permission: 'rewards' },
  { id: 'inventory', label: 'Inventory', permission: 'inventory' },
  { id: 'analytics', label: 'Analytics', permission: 'analytics' },
  { id: 'reservations', label: 'Reservations', permission: 'reservations' },
  { id: 'staff', label: 'Staff & Permissions', permission: 'admin' },
  { id: 'settings', label: 'Settings', permission: 'settings' },
]

const permissionLabels: Record<string, string> = {
  overview: 'Overview',
  orders: 'Orders',
  menu: 'Menu',
  customers: 'Customers',
  moments: 'Haven Moments',
  promotions: 'Promotions',
  qr: 'QR management',
  seo: 'SEO and brand content',
  payments: 'Payments',
  feedback: 'Feedback',
  rewards: 'Rewards',
  inventory: 'Inventory',
  analytics: 'Analytics',
  reservations: 'Reservations',
  settings: 'Settings and categories',
  kitchen: 'Kitchen display',
}

async function adminRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('x-haven-admin-token', token)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(path, { ...init, headers })
  const result = (await response.json()) as T & { error?: string }
  if (!response.ok) {
    throw new Error(result.error ?? 'Administrative request failed.')
  }
  return result
}

function formatNaira(valueKobo: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(valueKobo / 100)
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-NG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date)
}

function useAdminData<T>(
  token: string,
  path: string,
  dependencies: unknown[] = [],
) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function reload() {
    setLoading(true)
    setError('')
    try {
      setData(await adminRequest<T>(token, path))
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Data could not be loaded.',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [token, path, ...dependencies])

  return { data, error, loading, reload, setData }
}

function ResultMessage({
  error,
  notice,
}: {
  error: string
  notice: string
}) {
  return (
    <>
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
    </>
  )
}

function OverviewModule({ token }: { token: string }) {
  const { data, error, loading } = useAdminData<{ report: Overview }>(
    token,
    '/api/admin/overview',
  )
  const report = data?.report
  return (
    <section className="admin-module">
      <div className="admin-module-heading">
        <span className="section-kicker">Haven Kitchen Concept</span>
        <h2>Today at Haven</h2>
        <p>Current in-memory order totals, persistent feedback and stock alerts.</p>
      </div>
      <ResultMessage error={error} notice="" />
      {loading && <p>Loading restaurant overview…</p>}
      {report && (
        <div className="admin-metric-grid">
          {[
            ['Orders', String(report.orders)],
            ['Fulfilled', String(report.fulfilledOrders)],
            ['Average order value', formatNaira(report.averageOrderValueKobo)],
            ['Gross sales', formatNaira(report.grossSalesKobo)],
            ['Net sales', formatNaira(report.netSalesKobo)],
            ['Cancellations', String(report.cancellations)],
            ['Low-stock ingredients', String(report.lowStockItems)],
            ['New feedback', String(report.newFeedback)],
          ].map(([label, value]) => (
            <article key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function OrdersModule({ token }: { token: string }) {
  const { data, error, loading, reload } = useAdminData<{ orders: Order[] }>(
    token,
    '/api/admin/orders',
  )
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  async function updateStatus(orderId: string, status: string) {
    setActionError('')
    setNotice('')
    try {
      await adminRequest(token, `/api/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, reason: 'Updated from the admin dashboard' }),
      })
      setNotice(`Order ${orderId} updated.`)
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Order status could not be updated.',
      )
    }
  }

  return (
    <section className="admin-module">
      <div className="admin-module-heading">
        <h2>Orders</h2>
        <p>Order details are visible only to staff with order access.</p>
        <button type="button" onClick={() => void reload()}>Refresh</button>
      </div>
      <ResultMessage error={actionError || error} notice={notice} />
      {loading && <p>Loading orders…</p>}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Order</th><th>Time</th><th>Customer</th><th>Items</th>
              <th>Fulfillment</th><th>Payment</th><th>Total</th><th>Status</th>
              <th>Update</th>
            </tr>
          </thead>
          <tbody>
            {(data?.orders ?? []).map((order) => (
              <tr key={order.orderId}>
                <td><strong>{order.orderId}</strong></td>
                <td>{formatDate(order.createdAt)}</td>
                <td>
                  {order.customer.name}<br />
                  <small>{order.customer.phone}</small>
                </td>
                <td>
                  {order.items.map((item, index) => (
                    <div key={`${item.name}-${index}`}>
                      {item.quantity} × {item.name}
                      {item.extras.length > 0 && <small> · {item.extras.join(', ')}</small>}
                      {item.modifiers.length > 0 && <small> · {item.modifiers.join(', ')}</small>}
                    </div>
                  ))}
                  {order.notes && <small>Note: {order.notes}</small>}
                </td>
                <td>{order.fulfillment.type}</td>
                <td>{order.paymentMethod}<br /><small>{order.paymentStatus}</small></td>
                <td>{formatNaira(order.quote.totalKobo)}</td>
                <td>{order.status.replaceAll('_', ' ')}</td>
                <td>
                  <select
                    aria-label={`Update status for ${order.orderId}`}
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        void updateStatus(order.orderId, event.target.value)
                      }
                    }}
                  >
                    <option value="">Choose…</option>
                    {[
                      'accepted',
                      'preparing',
                      'ready',
                      'ready_for_pickup',
                      'out_for_delivery',
                      'delivered',
                      'collected',
                      'served',
                      'cancelled',
                      'rejected',
                    ].map((status) => (
                      <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && data?.orders.length === 0 && <p>No orders have been recorded in this server session.</p>}
      </div>
    </section>
  )
}

function CustomersModule({ token }: { token: string }) {
  const { data, error, loading } = useAdminData<{
    customers: Array<{
      name: string
      email: string
      phone: string
      orderCount: number
      completedOrders: number
      grossSpendKobo: number
      lastOrderAt: string
    }>
  }>(token, '/api/admin/customers')
  return (
    <section className="admin-module">
      <div className="admin-module-heading">
        <h2>Customers</h2>
        <p>Contact details are restricted to staff granted customer access.</p>
      </div>
      <ResultMessage error={error} notice="" />
      {loading && <p>Loading customers…</p>}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Orders</th><th>Completed</th><th>Spend</th><th>Last order</th></tr></thead>
          <tbody>
            {(data?.customers ?? []).map((customer) => (
              <tr key={customer.email || customer.phone}>
                <td>{customer.name}</td><td>{customer.email || '—'}</td>
                <td>{customer.phone}</td><td>{customer.orderCount}</td>
                <td>{customer.completedOrders}</td>
                <td>{formatNaira(customer.grossSpendKobo)}</td>
                <td>{formatDate(customer.lastOrderAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function PromotionsModule({ token }: { token: string }) {
  const { data, error, loading, reload } = useAdminData<{
    promotions: Promotion[]
  }>(token, '/api/admin/promotions')
  const [form, setForm] = useState({
    title: '',
    description: '',
    code: '',
    percent: 10,
    destination: '/menu',
  })
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setNotice('')
    try {
      await adminRequest(token, '/api/admin/promotions', {
        method: 'POST',
        body: JSON.stringify({ ...form, active: true }),
      })
      setForm({ title: '', description: '', code: '', percent: 10, destination: '/menu' })
      setNotice('Promotion saved. It will only be available when promotions are enabled.')
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Promotion could not be saved.',
      )
    }
  }

  async function toggle(promotion: Promotion) {
    setActionError('')
    try {
      await adminRequest(token, `/api/admin/promotions/${encodeURIComponent(promotion.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...promotion, active: !promotion.active }),
      })
      setNotice(`${promotion.active ? 'Promotion disabled' : 'Promotion enabled'}.`)
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Promotion could not be updated.',
      )
    }
  }

  return (
    <section className="admin-module">
      <div className="admin-module-heading">
        <h2>Promotions</h2>
        <p>Offers are not advertised or redeemable until the promotion service is enabled.</p>
      </div>
      <ResultMessage error={actionError || error} notice={notice} />
      <form className="admin-form-grid" onSubmit={save}>
        <label>Campaign title<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
        <label>Code<input required value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} /></label>
        <label>Discount (%)<input type="number" min="1" max="100" required value={form.percent} onChange={(event) => setForm({ ...form, percent: Number(event.target.value) })} /></label>
        <label>Campaign destination<input required value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} /></label>
        <label className="wide-field">Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <button className="primary-button" type="submit">Save promotion</button>
      </form>
      {loading && <p>Loading promotions…</p>}
      <div className="admin-record-list">
        {(data?.promotions ?? []).map((promotion) => (
          <article key={promotion.id}>
            <div><strong>{promotion.title}</strong><span>{promotion.code} · {promotion.percent}% · {promotion.destination}</span><small>{promotion.description}</small></div>
            <button type="button" onClick={() => void toggle(promotion)}>{promotion.active ? 'Disable' : 'Enable'}</button>
          </article>
        ))}
        {!loading && data?.promotions.length === 0 && <p>No promotions have been configured.</p>}
      </div>
    </section>
  )
}

function PaymentsModule({ token }: { token: string }) {
  const { data, error, loading, reload } = useAdminData<{
    configuredProvider: string
    providerAvailable: boolean
    payments: Array<{
      orderId: string
      createdAt: string
      paymentMethod: string
      paymentProvider: string
      paymentStatus: string
      refundStatus: string | null
      amountKobo: number
      refunds: Array<{ amountKobo: number; status: string }>
    }>
  }>(token, '/api/admin/payments')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  async function refund(orderId: string) {
    if (!window.confirm(`Submit a full refund request for ${orderId}?`)) return
    setActionError('')
    setNotice('')
    try {
      const storageKey = `haven-refund-key:${orderId}`
      const refundKey = sessionStorage.getItem(storageKey) ?? crypto.randomUUID()
      sessionStorage.setItem(storageKey, refundKey)
      await adminRequest(token, '/api/payments/refund', {
        method: 'POST',
        headers: { 'Idempotency-Key': refundKey },
        body: JSON.stringify({ orderId, reason: 'Refund requested from admin dashboard' }),
      })
      sessionStorage.removeItem(storageKey)
      setNotice(`Refund request recorded for ${orderId}.`)
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Refund request failed.',
      )
    }
  }

  return (
    <section className="admin-module">
      <div className="admin-module-heading">
        <h2>Payments</h2>
        <p>Provider: {data?.configuredProvider ?? 'Loading'} · {data?.providerAvailable ? 'connected' : 'not connected'}. Card details are never shown here.</p>
      </div>
      <ResultMessage error={actionError || error} notice={notice} />
      {loading && <p>Loading payment records…</p>}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Order</th><th>Time</th><th>Method</th><th>Provider</th><th>Status</th><th>Amount</th><th>Refunds</th><th>Action</th></tr></thead>
          <tbody>
            {(data?.payments ?? []).map((payment) => (
              <tr key={payment.orderId}>
                <td>{payment.orderId}</td><td>{formatDate(payment.createdAt)}</td>
                <td>{payment.paymentMethod}</td><td>{payment.paymentProvider}</td>
                <td>{payment.paymentStatus}</td><td>{formatNaira(payment.amountKobo)}</td>
                <td>{payment.refunds.map((refundEntry) => `${formatNaira(refundEntry.amountKobo)} (${refundEntry.status})`).join(', ') || payment.refundStatus || '—'}</td>
                <td>{payment.paymentStatus === 'paid' && <button type="button" onClick={() => void refund(payment.orderId)}>Request full refund</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function FeedbackModule({ token }: { token: string }) {
  const { data, error, loading, reload } = useAdminData<{ feedback: Feedback[] }>(
    token,
    '/api/admin/feedback',
  )
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  async function updateStatus(id: string, status: Feedback['status']) {
    setActionError('')
    try {
      await adminRequest(token, `/api/admin/feedback/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setNotice('Feedback status updated.')
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Feedback could not be updated.',
      )
    }
  }

  return (
    <section className="admin-module">
      <div className="admin-module-heading"><h2>Customer feedback</h2><p>Submitted feedback is private to authorized staff.</p></div>
      <ResultMessage error={actionError || error} notice={notice} />
      {loading && <p>Loading feedback…</p>}
      <div className="admin-record-list">
        {(data?.feedback ?? []).map((entry) => (
          <article key={entry.id}>
            <div><strong>{entry.name} · {entry.id}</strong><span>{formatDate(entry.receivedAt)} · {entry.email || 'No email'}{entry.campaign ? ` · ${entry.campaign}` : ''}</span><p>{entry.feedback}</p></div>
            <select value={entry.status} onChange={(event) => void updateStatus(entry.id, event.target.value as Feedback['status'])}>
              <option value="new">New</option><option value="reviewed">Reviewed</option><option value="resolved">Resolved</option>
            </select>
          </article>
        ))}
        {!loading && data?.feedback.length === 0 && <p>No feedback has been received.</p>}
      </div>
    </section>
  )
}

function InventoryModule({ token }: { token: string }) {
  const { data, error, loading, reload } = useAdminData<{
    items: InventoryItem[]
    menuItems: Array<{ id: number; name: string; available: boolean }>
    ledger: Array<{
      id: string
      ingredientId: string
      delta: number
      newQuantity: number
      reason: string
      occurredAt: string
    }>
  }>(token, '/api/admin/inventory')
  const [form, setForm] = useState({
    editId: '',
    name: '',
    unit: 'kg',
    supplier: '',
    stockQuantity: 0,
    lowStockThreshold: 0,
    itemId: '',
    quantityPerServing: '',
  })
  const [adjustments, setAdjustments] = useState<Record<string, { delta: string; reason: string }>>({})
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  async function addIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setNotice('')
    const recipe = form.itemId
      ? [{ itemId: Number(form.itemId), quantityPerServing: Number(form.quantityPerServing) }]
      : []
    try {
      await adminRequest(
        token,
        form.editId
          ? `/api/admin/inventory/${encodeURIComponent(form.editId)}`
          : '/api/admin/inventory',
        {
          method: form.editId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: form.name,
          unit: form.unit,
          supplier: form.supplier,
          stockQuantity: Number(form.stockQuantity),
          lowStockThreshold: Number(form.lowStockThreshold),
          recipe,
        }),
        },
      )
      setForm({ editId: '', name: '', unit: 'kg', supplier: '', stockQuantity: 0, lowStockThreshold: 0, itemId: '', quantityPerServing: '' })
      setNotice(form.editId
        ? 'Ingredient updated; linked menu availability has been refreshed.'
        : 'Ingredient saved; linked menu availability has been refreshed.')
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Ingredient could not be saved.',
      )
    }
  }

  async function adjust(item: InventoryItem) {
    const adjustment = adjustments[item.id]
    if (!adjustment) return
    setActionError('')
    setNotice('')
    try {
      await adminRequest(token, `/api/admin/inventory/${encodeURIComponent(item.id)}/adjustments`, {
        method: 'POST',
        body: JSON.stringify({
          delta: Number(adjustment.delta),
          reason: adjustment.reason,
        }),
      })
      setNotice(`${item.name} stock adjusted.`)
      setAdjustments((current) => ({ ...current, [item.id]: { delta: '', reason: '' } }))
      await reload()
    } catch (requestError: unknown) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Stock adjustment failed.',
      )
    }
  }

  function editIngredient(item: InventoryItem) {
    const linkedRecipe = item.recipe[0]
    setForm({
      editId: item.id,
      name: item.name,
      unit: item.unit,
      supplier: item.supplier,
      stockQuantity: item.stockQuantity,
      lowStockThreshold: item.lowStockThreshold,
      itemId: linkedRecipe ? String(linkedRecipe.itemId) : '',
      quantityPerServing: linkedRecipe
        ? String(linkedRecipe.quantityPerServing)
        : '',
    })
    setNotice('')
    setActionError('')
  }

  return (
    <section className="admin-module">
      <div className="admin-module-heading"><h2>Inventory</h2><p>Stock adjustments are recorded in an audit ledger. Linked ingredients can make menu items unavailable when a serving cannot be prepared.</p></div>
      <ResultMessage error={actionError || error} notice={notice} />
      <form className="admin-form-grid" onSubmit={addIngredient}>
        <label>Ingredient<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Unit<input required value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="kg, litre, pieces" /></label>
        <label>Supplier<input value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} /></label>
        <label>Opening stock<input type="number" min="0" step="0.001" required disabled={Boolean(form.editId)} value={form.stockQuantity} onChange={(event) => setForm({ ...form, stockQuantity: Number(event.target.value) })} /></label>
        <label>Low-stock alert at<input type="number" min="0" step="0.001" required value={form.lowStockThreshold} onChange={(event) => setForm({ ...form, lowStockThreshold: Number(event.target.value) })} /></label>
        <label>
          Link to menu item
          <select value={form.itemId} onChange={(event) => setForm({ ...form, itemId: event.target.value })}>
            <option value="">No availability link</option>
            {(data?.menuItems ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}{item.available ? '' : ' (currently unavailable)'}
              </option>
            ))}
          </select>
        </label>
        <label>Usage per serving<input type="number" min="0.001" step="0.001" value={form.quantityPerServing} disabled={!form.itemId} onChange={(event) => setForm({ ...form, quantityPerServing: event.target.value })} /></label>
        <button className="primary-button" type="submit">
          {form.editId ? 'Update ingredient' : 'Add ingredient'}
        </button>
        {form.editId && (
          <button
            type="button"
            onClick={() =>
              setForm({
                editId: '',
                name: '',
                unit: 'kg',
                supplier: '',
                stockQuantity: 0,
                lowStockThreshold: 0,
                itemId: '',
                quantityPerServing: '',
              })
            }
          >
            Cancel edit
          </button>
        )}
      </form>
      {loading && <p>Loading stock…</p>}
      <div className="admin-record-list">
        {(data?.items ?? []).map((item) => (
          <article key={item.id} className={item.lowStock ? 'inventory-low' : ''}>
            <div><strong>{item.name} · {item.stockQuantity} {item.unit}</strong><span>{item.supplier || 'Supplier not set'} · alert at {item.lowStockThreshold} {item.unit}</span><small>{item.lowStock ? 'Low stock' : 'Stock level healthy'}{item.recipe.length ? ` · linked to ${item.recipe.length} menu item(s)` : ''}</small></div>
            <div className="inventory-adjust-row">
              <button type="button" onClick={() => editIngredient(item)}>Edit details</button>
              <input aria-label={`Stock change for ${item.name}`} type="number" step="0.001" value={adjustments[item.id]?.delta ?? ''} onChange={(event) => setAdjustments((current) => ({ ...current, [item.id]: { delta: event.target.value, reason: current[item.id]?.reason ?? '' } }))} placeholder="+/- quantity" />
              <input aria-label={`Adjustment reason for ${item.name}`} value={adjustments[item.id]?.reason ?? ''} onChange={(event) => setAdjustments((current) => ({ ...current, [item.id]: { delta: current[item.id]?.delta ?? '', reason: event.target.value } }))} placeholder="Reason" />
              <button type="button" onClick={() => void adjust(item)}>Adjust stock</button>
            </div>
          </article>
        ))}
        {!loading && data?.items.length === 0 && <p>No ingredients have been added.</p>}
      </div>
      <details className="admin-ledger">
        <summary>Recent stock adjustments</summary>
        {(data?.ledger ?? []).slice(-30).reverse().map((entry) => (
          <p key={entry.id}>{formatDate(entry.occurredAt)} · {entry.delta > 0 ? '+' : ''}{entry.delta} · {entry.reason} · balance {entry.newQuantity}</p>
        ))}
      </details>
    </section>
  )
}

function AnalyticsModule({ token }: { token: string }) {
  const { data, error, loading } = useAdminData<{ report: AnalyticsReport }>(
    token,
    '/api/admin/analytics',
  )
  const report = data?.report
  return (
    <section className="admin-module">
      <div className="admin-module-heading"><h2>Operational analytics</h2><p>Sales include fulfilled orders. Amounts separate gross item sales, discounts, fees, refunds and net sales.</p></div>
      <ResultMessage error={error} notice="" />
      {loading && <p>Loading analytics…</p>}
      {report && (
        <>
          <div className="admin-metric-grid">
            {[
              ['Orders', report.orders],
              ['Fulfilled orders', report.fulfilledOrders],
              ['Average order value', formatNaira(report.averageOrderValueKobo)],
              ['Gross item sales', formatNaira(report.grossSalesKobo)],
              ['Discounts', formatNaira(report.discountsKobo)],
              ['Fees', formatNaira(report.feesKobo)],
              ['Refunds', formatNaira(report.refundsKobo)],
              ['Net sales', formatNaira(report.netSalesKobo)],
              ['Net collected', formatNaira(report.netCollectedKobo)],
              ['Repeat customers', report.repeatCustomers],
              ['Cancellations', report.cancellations],
              ['Rejected orders', report.rejectedOrders],
            ].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
          </div>
          <div className="admin-data-grid">
            <article><h3>Popular items</h3>{report.popularItems.map((item) => <p key={item.itemId}>{item.name} · {item.quantity} sold · {formatNaira(item.salesKobo)}</p>)}</article>
            <article><h3>Payment breakdown</h3>{Object.entries(report.payments).map(([method, value]) => <p key={method}>{method} · {value.orderCount} orders · paid {formatNaira(value.paidKobo)} · pending {formatNaira(value.pendingKobo)} · refunded {formatNaira(value.refundedKobo)}</p>)}</article>
            <article><h3>Haven Moments</h3>{report.havenMoments.map((moment) => <p key={moment.id}>{moment.title} · {moment.views} views</p>)}</article>
            <article><h3>QR performance</h3>{report.qrCampaigns.map((campaign) => <p key={campaign.id}>{campaign.label} · {campaign.uniqueVisitors} unique visits · {campaign.completedOrders} fulfilled orders · {formatNaira(campaign.attributedSalesKobo)}</p>)}</article>
            <article><h3>Organic search</h3><p>{report.organicSearch.landingVisits} landing visits · {report.organicSearch.menuViews} menu views · {report.organicSearch.completedOrders} fulfilled orders · {report.organicSearch.conversionRatePercent}% conversion</p></article>
            <article><h3>Feedback</h3><p>{report.feedback.received} received · {report.feedback.new} new · {report.feedback.reviewed} reviewed · {report.feedback.resolved} resolved</p></article>
          </div>
        </>
      )}
    </section>
  )
}

function StaffModule({ token }: { token: string }) {
  const { data, error, loading, reload } = useAdminData<{
    staff: StaffAccount[]
    availablePermissions: string[]
  }>(token, '/api/admin/staff')
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<string[]>(['orders'])
  const [newToken, setNewToken] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setNotice('')
    try {
      const result = await adminRequest<{ token: string; account: StaffAccount }>(
        token,
        '/api/admin/staff',
        {
          method: 'POST',
          body: JSON.stringify({ name, permissions: selected }),
        },
      )
      setNewToken(result.token)
      setName('')
      setNotice(`Access token created for ${result.account.name}. Copy it now; it will not be shown again.`)
      await reload()
    } catch (requestError: unknown) {
      setActionError(requestError instanceof Error ? requestError.message : 'Staff account could not be created.')
    }
  }

  async function revoke(id: string) {
    setActionError('')
    try {
      await adminRequest(token, `/api/admin/staff/${encodeURIComponent(id)}/revoke`, {
        method: 'PATCH',
      })
      setNotice('Staff access revoked.')
      await reload()
    } catch (requestError: unknown) {
      setActionError(requestError instanceof Error ? requestError.message : 'Staff access could not be revoked.')
    }
  }

  const permissions = data?.availablePermissions ?? []
  return (
    <section className="admin-module">
      <div className="admin-module-heading"><h2>Staff and permissions</h2><p>Staff credentials are high-entropy access tokens stored as hashes on the server. They are shown only once and can be revoked here.</p></div>
      <ResultMessage error={actionError || error} notice={notice} />
      <form className="admin-form-grid" onSubmit={createStaff}>
        <label>Staff name<input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <fieldset className="admin-permission-list"><legend>Access scopes</legend>
          {permissions.map((permission) => (
            <label key={permission}><input type="checkbox" checked={selected.includes(permission)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, permission] : current.filter((entry) => entry !== permission))} />{permissionLabels[permission] ?? permission}</label>
          ))}
        </fieldset>
        <button className="primary-button" type="submit">Create staff access</button>
      </form>
      {newToken && <div className="admin-token-once"><strong>Copy this token now</strong><code>{newToken}</code><button type="button" onClick={() => void navigator.clipboard.writeText(newToken)}>Copy token</button></div>}
      {loading && <p>Loading staff…</p>}
      <div className="admin-record-list">
        {(data?.staff ?? []).map((staff) => (
          <article key={staff.id}>
            <div><strong>{staff.name}</strong><span>{staff.permissions.map((permission) => permissionLabels[permission] ?? permission).join(' · ')}</span><small>Created {formatDate(staff.createdAt)}{staff.revokedAt ? ` · revoked ${formatDate(staff.revokedAt)}` : ''}</small></div>
            {!staff.revokedAt && <button type="button" onClick={() => void revoke(staff.id)}>Revoke access</button>}
          </article>
        ))}
        {!loading && data?.staff.length === 0 && <p>No staff tokens have been created.</p>}
      </div>
    </section>
  )
}

function ReservationsModule() {
  const [status, setStatus] = useState<'loading' | 'disabled' | 'enabled'>('loading')
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/site')
      .then(async (response) => {
        if (!response.ok) throw new Error('Restaurant settings could not be loaded.')
        const result = (await response.json()) as {
          site: { settings: { optionalServices: { reservations: boolean } } }
        }
        setStatus(result.site.settings.optionalServices.reservations ? 'enabled' : 'disabled')
      })
      .catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : 'Restaurant settings could not be loaded.')
      })
  }, [])
  return (
    <section className="admin-module">
      <div className="admin-module-heading"><h2>Reservations</h2><p>Reservations and table QR ordering are disabled unless Haven confirms dine-in service and enables them.</p></div>
      <ResultMessage error={error} notice="" />
      {status === 'loading' && <p>Checking restaurant service settings…</p>}
      {status === 'disabled' && <p className="service-disabled">Reservations are disabled. The public site will not imply that dine-in service is offered.</p>}
      {status === 'enabled' && <p className="admin-error" role="alert">Reservations are enabled, but a reservation provider and availability rules still need configuration.</p>}
    </section>
  )
}

export function AdminOperationsDashboard({
  renderContentModule,
}: {
  renderContentModule: (
    module: ModuleId,
    token: string,
    isOwner: boolean,
  ) => ReactNode
}) {
  const [token, setToken] = useState(
    () => sessionStorage.getItem('haven-admin-token') ?? '',
  )
  const [candidateToken, setCandidateToken] = useState('')
  const [session, setSession] = useState<AdminSession | null>(null)
  const [authError, setAuthError] = useState('')
  const [checking, setChecking] = useState(false)
  const [activeModule, setActiveModule] = useState<ModuleId>('overview')

  async function authenticate(value: string) {
    setChecking(true)
    setAuthError('')
    try {
      const result = await adminRequest<AdminSession>(
        value,
        '/api/admin/session',
      )
      sessionStorage.setItem('haven-admin-token', value)
      setToken(value)
      setCandidateToken('')
      setSession(result)
    } catch (requestError: unknown) {
      sessionStorage.removeItem('haven-admin-token')
      setToken('')
      setSession(null)
      setAuthError(
        requestError instanceof Error
          ? requestError.message
          : 'Administrative access could not be verified.',
      )
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    if (token) void authenticate(token)
  }, [])

  const allowedModules = useMemo(
    () =>
      modules.filter(
        (module) =>
          session?.isOwner ||
          session?.permissions.includes('*') ||
          session?.permissions.includes(module.permission),
      ),
    [session],
  )

  useEffect(() => {
    if (session && !allowedModules.some((module) => module.id === activeModule)) {
      setActiveModule(allowedModules[0]?.id ?? 'overview')
    }
  }, [activeModule, allowedModules, session])

  function logout() {
    sessionStorage.removeItem('haven-admin-token')
    setSession(null)
    setToken('')
    setActiveModule('overview')
  }

  function content() {
    switch (activeModule) {
      case 'overview':
        return <OverviewModule token={token} />
      case 'orders':
        return <OrdersModule token={token} />
      case 'customers':
        return <CustomersModule token={token} />
      case 'promotions':
        return <PromotionsModule token={token} />
      case 'payments':
        return <PaymentsModule token={token} />
      case 'feedback':
        return <FeedbackModule token={token} />
      case 'inventory':
        return <InventoryModule token={token} />
      case 'analytics':
        return <AnalyticsModule token={token} />
      case 'staff':
        return <StaffModule token={token} />
      case 'reservations':
        return <ReservationsModule />
      default:
        return renderContentModule(
          activeModule,
          token,
          Boolean(session?.isOwner),
        )
    }
  }

  if (!session) {
    return (
      <section className="admin-auth-section">
        <div className="admin-auth-card">
          <span className="section-kicker">Haven Kitchen Concept</span>
          <h1>Restaurant administration</h1>
          <p>Enter an authorized Haven access token. Staff access is limited to assigned permissions.</p>
          <form onSubmit={(event) => { event.preventDefault(); void authenticate(candidateToken) }}>
            <label>Access token<input type="password" autoComplete="current-password" value={candidateToken} onChange={(event) => setCandidateToken(event.target.value)} required /></label>
            <button className="primary-button" type="submit" disabled={checking}>{checking ? 'Checking access…' : 'Sign in securely'}</button>
          </form>
          {authError && <p className="admin-error" role="alert">{authError}</p>}
        </div>
      </section>
    )
  }

  return (
    <section className="admin-dashboard-shell">
      <div className="admin-dashboard-top">
        <div><span className="section-kicker">Haven Kitchen Concept</span><h1>Restaurant dashboard</h1><p>{session.isOwner ? 'Owner access' : 'Staff access'} · {session.isOwner ? 'All modules' : session.permissions.map((permission) => permissionLabels[permission] ?? permission).join(', ')}</p></div>
        <button type="button" onClick={logout}>Sign out</button>
      </div>
      <div className="admin-dashboard-layout">
        <nav className="admin-module-nav" aria-label="Administration modules">
          {allowedModules.map((module) => (
            <button key={module.id} type="button" className={activeModule === module.id ? 'active' : ''} onClick={() => setActiveModule(module.id)}>{module.label}</button>
          ))}
          {(session.isOwner || session.permissions.includes('kitchen')) && <a href="/kitchen">Kitchen display ↗</a>}
        </nav>
        <div className="admin-module-content">{content()}</div>
      </div>
    </section>
  )
}

type KitchenOrder = {
  orderNumber: string
  orderedAt: string
  items: Array<{
    name: string
    quantity: number
    extras: string[]
    modifiers: string[]
  }>
  specialInstructions: string
  preparationEstimateMinutes: number
  currentStatus: string
  fulfillmentType: string
}

export function KitchenDisplay() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem('haven-admin-token') ?? '',
  )
  const [candidateToken, setCandidateToken] = useState('')
  const [authorized, setAuthorized] = useState(false)
  const [checking, setChecking] = useState(false)
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadOrders(accessToken: string) {
    try {
      const result = await adminRequest<{ orders: KitchenOrder[] }>(
        accessToken,
        '/api/kitchen/orders',
      )
      setOrders(result.orders)
      setError('')
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Kitchen orders could not be loaded.')
    }
  }

  async function authenticate(value: string) {
    setChecking(true)
    setError('')
    try {
      const result = await adminRequest<AdminSession>(value, '/api/admin/session')
      if (!result.isOwner && !result.permissions.includes('kitchen')) {
        throw new Error('This token does not have kitchen permissions.')
      }
      sessionStorage.setItem('haven-admin-token', value)
      setToken(value)
      setCandidateToken('')
      setAuthorized(true)
      await loadOrders(value)
    } catch (requestError: unknown) {
      setAuthorized(false)
      setError(requestError instanceof Error ? requestError.message : 'Kitchen access could not be verified.')
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    if (token) void authenticate(token)
  }, [])

  useEffect(() => {
    if (!authorized || !token) return
    const timer = window.setInterval(() => void loadOrders(token), 15000)
    return () => window.clearInterval(timer)
  }, [authorized, token])

  async function updateStatus(order: KitchenOrder, status: string) {
    setError('')
    setNotice('')
    try {
      await adminRequest(
        token,
        `/api/kitchen/orders/${encodeURIComponent(order.orderNumber)}/status`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
      )
      setNotice(`${order.orderNumber} updated.`)
      await loadOrders(token)
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Kitchen status could not be updated.')
    }
  }

  if (!authorized) {
    return (
      <section className="kitchen-auth">
        <div className="kitchen-login-card">
          <span className="section-kicker">Haven Kitchen</span>
          <h1>Kitchen display</h1>
          <p>Sign in with a token granted kitchen permissions. Customer contact details are not shown on this screen.</p>
          <form onSubmit={(event) => { event.preventDefault(); void authenticate(candidateToken) }}>
            <label>Kitchen access token<input type="password" value={candidateToken} onChange={(event) => setCandidateToken(event.target.value)} required /></label>
            <button className="primary-button" disabled={checking}>{checking ? 'Checking access…' : 'Open kitchen display'}</button>
          </form>
          {error && <p className="admin-error" role="alert">{error}</p>}
        </div>
      </section>
    )
  }

  return (
    <main className="kitchen-board">
      <header className="kitchen-board-header">
        <div><span>HAVEN KITCHEN CONCEPT</span><h1>Kitchen queue</h1><p>Orders refresh every 15 seconds · {orders.length} active</p></div>
        <div><button type="button" onClick={() => void loadOrders(token)}>Refresh now</button><button type="button" onClick={() => { sessionStorage.removeItem('haven-admin-token'); setAuthorized(false); setToken('') }}>Sign out</button></div>
      </header>
      <ResultMessage error={error} notice={notice} />
      <section className="kitchen-order-grid">
        {orders.map((order) => (
          <article className={`kitchen-order-card status-${order.currentStatus}`} key={order.orderNumber}>
            <header><div><strong>{order.orderNumber}</strong><span>{formatDate(order.orderedAt)}</span></div><b>{order.currentStatus.replaceAll('_', ' ')}</b></header>
            <div className="kitchen-order-meta"><span>{order.fulfillmentType}</span><span>Estimate {order.preparationEstimateMinutes || '—'} min</span></div>
            <ul>{order.items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <strong><b>{item.quantity}×</b> {item.name}</strong>
                {item.extras.length > 0 && <span>Extras: {item.extras.join(', ')}</span>}
                {item.modifiers.length > 0 && <span>{item.modifiers.join(' · ')}</span>}
              </li>
            ))}</ul>
            {order.specialInstructions && <div className="kitchen-instructions"><strong>Special instructions</strong><p>{order.specialInstructions}</p></div>}
            <div className="kitchen-order-actions">
              {order.currentStatus === 'order_placed' || order.currentStatus === 'payment_confirmed' ? <button type="button" onClick={() => void updateStatus(order, 'accepted')}>Accept</button> : null}
              {order.currentStatus === 'accepted' ? <button type="button" onClick={() => void updateStatus(order, 'preparing')}>Start preparing</button> : null}
              {order.currentStatus === 'preparing' && order.fulfillmentType === 'pickup' ? <button type="button" onClick={() => void updateStatus(order, 'ready_for_pickup')}>Ready for pickup</button> : null}
              {order.currentStatus === 'preparing' && order.fulfillmentType !== 'pickup' ? <button type="button" onClick={() => void updateStatus(order, 'ready')}>Mark ready</button> : null}
            </div>
          </article>
        ))}
        {orders.length === 0 && <div className="kitchen-empty"><h2>Kitchen is clear</h2><p>Newly accepted orders will appear here automatically.</p></div>}
      </section>
    </main>
  )
}
