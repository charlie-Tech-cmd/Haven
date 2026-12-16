import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { MenuItem } from './experience'

type PaymentMethod = {
  id: string
  label: string
  type: 'cash' | 'provider'
}

type CheckoutConfig = {
  giftEnabled: boolean
  groupEnabled: boolean
  rewardsEnabled: boolean
  paymentMethods: PaymentMethod[]
  rewardRules: {
    repeatOrderPoints: number
    pointsPerKobo: number
    redemptionKoboPerPoint: number
    expirationDays: number
  }
}

type GroupRecord = {
  groupId: string
  title: string
  cutoffAt: string
  finalizedAt: string | null
  orderId: string | null
  totalKobo: number | null
  orderStatus: {
    statusLabel: string
    paymentStatus: string
  } | null
  participants: Array<{
    participantId: string
    name: string
    items: Array<{
      id: number
      quantity: number
      extras: string[]
      modifiers: Record<string, string>
    }>
    notes: string
    totalKobo: number
  }>
  role: 'organizer' | 'participant'
}

type GiftStatusResponse = {
  gift: {
    giftId: string
    orderId: string
    scheduledAt: string
    status: string
  }
  status: {
    statusLabel: string
    paymentStatus: string
    statusHistory: Array<{
      statusLabel?: string
      status: string
      occurredAt: string
    }>
  } | null
}

function formatNaira(priceKobo: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(priceKobo / 100)
}

function profileId() {
  const existing = localStorage.getItem('haven-retention-profile-id')
  if (existing) return JSON.parse(existing) as string
  const id = crypto.randomUUID()
  localStorage.setItem('haven-retention-profile-id', JSON.stringify(id))
  return id
}

export function GiftOrderPage({
  menuItems,
}: {
  menuItems: MenuItem[]
}) {
  const [config, setConfig] = useState<CheckoutConfig | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [trackingLink, setTrackingLink] = useState(
    () => sessionStorage.getItem('haven-gift-tracking') ?? '',
  )
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState({
    payerName: '',
    payerPhone: '',
    payerEmail: '',
    recipientName: '',
    recipientPhone: '',
    recipientAddress: '',
    scheduledAt: '',
    message: '',
    paymentMethod: '',
  })
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([])

  useEffect(() => {
    fetch('/api/checkout/config')
      .then((response) => response.json())
      .then((result: CheckoutConfig) => {
        setConfig(result)
        setForm((current) => ({
          ...current,
          paymentMethod: result.paymentMethods[0]?.id ?? '',
        }))
      })
      .catch(() => setError('Gift ordering settings could not be loaded.'))
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/gifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: form.payerName,
          payerPhone: form.payerPhone,
          payerEmail: form.payerEmail,
          paymentMethod: form.paymentMethod,
          rewardProfileId: profileId(),
          items: selectedItemIds.map((id) => ({
            id,
            quantity: 1,
            extras: [],
            modifiers: {},
          })),
          gift: {
            recipientName: form.recipientName,
            recipientPhone: form.recipientPhone,
            recipientAddress: form.recipientAddress,
            scheduledAt: new Date(form.scheduledAt).toISOString(),
            message: form.message,
          },
        }),
      })
      const result = (await response.json()) as {
        error?: string
        gift?: { giftId: string; orderId: string; scheduledAt: string }
        trackingToken?: string
        order?: { payment?: { authorizationUrl?: string } }
      }
      if (!response.ok || !result.gift || !result.trackingToken) {
        throw new Error(result.error ?? 'Gift order could not be created.')
      }
      const link =
        `${window.location.origin}/gift/${result.gift.giftId}` +
        `#token=${encodeURIComponent(result.trackingToken)}`
      sessionStorage.setItem('haven-gift-tracking', link)
      setTrackingLink(link)
      if (result.order?.payment?.authorizationUrl) {
        window.location.assign(result.order.payment.authorizationUrl)
        return
      }
      setNotice(
        `Gift received. Reference ${result.gift.giftId}. Order ${result.gift.orderId}.`,
      )
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Gift order could not be created.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (config && !config.giftEnabled) {
    return (
      <section className="service-empty">
        <h1>Gift ordering is not currently enabled.</h1>
      </section>
    )
  }

  return (
    <section className="service-section">
      <div className="service-heading">
        <span className="section-kicker">Gift a Haven meal</span>
        <h1>Send something delicious.</h1>
        <p>
          Add recipient and delivery details, schedule the delivery and include
          an optional personal message.
        </p>
      </div>
      <form className="service-form" onSubmit={submit}>
        <fieldset>
          <legend>Your details</legend>
          {[
            ['payerName', 'Your name'],
            ['payerPhone', 'Your phone number'],
            ['payerEmail', 'Your email'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type={
                  key === 'payerEmail'
                    ? 'email'
                    : key === 'payerPhone'
                      ? 'tel'
                      : 'text'
                }
                autoComplete={
                  key === 'payerEmail'
                    ? 'email'
                    : key === 'payerPhone'
                      ? 'tel'
                      : 'name'
                }
                inputMode={key === 'payerPhone' ? 'tel' : undefined}
                maxLength={key === 'payerPhone' ? 19 : undefined}
                placeholder={key === 'payerPhone' ? '080… or +234…' : undefined}
                value={form[key as keyof typeof form]}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
                required
              />
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Recipient details</legend>
          <label>
            Recipient name
            <input
              value={form.recipientName}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  recipientName: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Recipient phone
            <input
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              maxLength={19}
              placeholder="080… or +234…"
              value={form.recipientPhone}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  recipientPhone: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Delivery address, area and nearest landmark
            <textarea
              value={form.recipientAddress}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  recipientAddress: event.target.value,
                }))
              }
              placeholder="Street or estate, area, and a nearby landmark"
              required
            />
          </label>
          <label>
            Scheduled delivery
            <input
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  scheduledAt: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Personal message
            <textarea
              value={form.message}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  message: event.target.value,
                }))
              }
              maxLength={280}
            />
          </label>
        </fieldset>
        <fieldset>
          <legend>Choose a meal</legend>
          {menuItems.filter((item) => item.available).map((item) => (
            <label className="toggle-row" key={item.id}>
              <input
                type="checkbox"
                checked={selectedItemIds.includes(item.id)}
                onChange={(event) =>
                  setSelectedItemIds((current) =>
                    event.target.checked
                      ? [...current, item.id]
                      : current.filter((id) => id !== item.id),
                  )
                }
              />
              {item.name} · {formatNaira(item.priceKobo)}
            </label>
          ))}
        </fieldset>
        <label>
          Payment method
          <select
            value={form.paymentMethod}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                paymentMethod: event.target.value,
              }))
            }
          >
            {config?.paymentMethods.map((method) => (
              <option key={method.id} value={method.id}>
                {method.label}
              </option>
            ))}
          </select>
        </label>
        <button
          className="primary-button"
          type="submit"
          disabled={submitting || selectedItemIds.length === 0}
        >
          {submitting ? 'Submitting…' : 'Create gift order'}
        </button>
        {notice && <p role="status">{notice}</p>}
        {trackingLink && (
          <p>
            Track gift delivery: <Link to={trackingLink.replace(window.location.origin, '')}>Open gift status</Link>
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}

export function GiftStatusPage() {
  const { id } = useParams()
  const location = useLocation()
  const trackingToken = new URLSearchParams(location.hash.slice(1)).get('token')
  const [result, setResult] = useState<GiftStatusResponse | null>(null)
  const [error, setError] = useState('')
  const missingAccess = !id || !trackingToken

  useEffect(() => {
    if (!id || !trackingToken) return
    fetch(`/api/gifts/${encodeURIComponent(id)}`, {
      headers: { 'x-gift-tracking-token': trackingToken },
    })
      .then(async (response) => {
        const body = (await response.json()) as {
          error?: string
          gift?: GiftStatusResponse['gift']
          status?: GiftStatusResponse['status']
        }
        if (!response.ok || !body.gift) {
          throw new Error(body.error ?? 'Gift status could not be loaded.')
        }
        setResult({ gift: body.gift, status: body.status ?? null })
      })
      .catch((requestError: unknown) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Gift status could not be loaded.',
        ),
      )
  }, [id, trackingToken])

  return (
    <section className="service-section">
      <div className="service-heading">
        <span className="section-kicker">Private gift tracking</span>
        <h1>Gift delivery status</h1>
      </div>
      {result && (
        <div className="group-review">
          <p>Gift reference: {result.gift.giftId}</p>
          <p>
            Scheduled delivery:{' '}
            {new Date(result.gift.scheduledAt).toLocaleString()}
          </p>
          <p>Order status: {result.status?.statusLabel ?? 'Status unavailable'}</p>
          <p>
            Payment status:{' '}
            {result.status?.paymentStatus ?? 'Status unavailable'}
          </p>
          {result.status?.statusHistory.map((entry, index) => (
            <p key={`${entry.status}-${index}`}>
              {entry.statusLabel ?? entry.status} ·{' '}
              {new Date(entry.occurredAt).toLocaleString()}
            </p>
          ))}
        </div>
      )}
      {missingAccess && (
        <p role="alert">This private gift-tracking link is invalid or incomplete.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <Link className="text-link" to="/gift-order">
        Place another gift order
      </Link>
    </section>
  )
}

export function GroupOrderPage({
  menuItems,
}: {
  menuItems: MenuItem[]
}) {
  const { id } = useParams()
  const location = useLocation()
  const linkParams = new URLSearchParams(location.hash.slice(1))
  const organizerToken = linkParams.get('organizer')
  const shareToken = linkParams.get('join')
  const [config, setConfig] = useState<CheckoutConfig | null>(null)
  const [group, setGroup] = useState<GroupRecord | null>(null)
  const [participantToken, setParticipantToken] = useState(() =>
    id ? sessionStorage.getItem(`haven-group-${id}-participant-token`) ?? '' : '',
  )
  const [participantId, setParticipantId] = useState(() =>
    id ? sessionStorage.getItem(`haven-group-${id}-participant-id`) ?? '' : '',
  )
  const [participantName, setParticipantName] = useState('')
  const [participantItems, setParticipantItems] = useState<number[]>([])
  const [participantNotes, setParticipantNotes] = useState('')
  const [createForm, setCreateForm] = useState({
    title: '',
    organizerName: '',
    organizerEmail: '',
    cutoffAt: '',
  })
  const [finalizeForm, setFinalizeForm] = useState({
    phone: '',
    address: '',
    notes: '',
    paymentMethod: '',
  })
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [groupLinks, setGroupLinks] = useState<{
    organizerUrl: string
    participantUrl: string
  } | null>(null)

  useEffect(() => {
    fetch('/api/checkout/config')
      .then((response) => response.json())
      .then((result: CheckoutConfig) => {
        setConfig(result)
        setFinalizeForm((current) => ({
          ...current,
          paymentMethod: result.paymentMethods[0]?.id ?? '',
        }))
      })
  }, [])

  useEffect(() => {
    if (!id || (!organizerToken && !participantToken)) return
    fetch(`/api/groups/${id}`, {
      headers: {
        'x-group-token': organizerToken ?? participantToken,
      },
    })
      .then((response) => response.json())
      .then((result: { group?: GroupRecord }) => {
        if (result.group) setGroup(result.group)
      })
  }, [id, organizerToken, participantToken])

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...createForm,
          cutoffAt: new Date(createForm.cutoffAt).toISOString(),
        }),
      })
      const result = (await response.json()) as {
        error?: string
        group?: GroupRecord & {
          organizerToken: string
          shareToken: string
        }
        organizerUrl?: string
        participantUrl?: string
      }
      if (!response.ok || !result.group) {
        throw new Error(result.error ?? 'Group order could not be created.')
      }
      if (!result.organizerUrl || !result.participantUrl) {
        throw new Error('The group links were not returned by the server.')
      }
      setGroupLinks({
        organizerUrl: result.organizerUrl,
        participantUrl: result.participantUrl,
      })
      setNotice('Group created. Share the participant link with your group.')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Group order could not be created.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function joinGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id || !shareToken) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/groups/${id}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shareToken,
          name: participantName,
        }),
      })
      const result = (await response.json()) as {
        error?: string
        participant?: {
          participantId: string
          participantToken: string
        }
      }
      if (!response.ok || !result.participant) {
        throw new Error(result.error ?? 'Could not join group.')
      }
      setParticipantId(result.participant.participantId)
      setParticipantToken(result.participant.participantToken)
      sessionStorage.setItem(
        `haven-group-${id}-participant-id`,
        result.participant.participantId,
      )
      sessionStorage.setItem(
        `haven-group-${id}-participant-token`,
        result.participant.participantToken,
      )
      setNotice('You joined the group. Choose your meals.')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not join group.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function saveParticipant() {
    if (!id || !participantId || !participantToken) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch(
        `/api/groups/${id}/participants/${participantId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            items: participantItems.map((itemId) => ({
              id: itemId,
              quantity: 1,
              extras: [],
              modifiers: {},
            })),
            notes: participantNotes,
          }),
          headers: {
            'Content-Type': 'application/json',
            'x-participant-token': participantToken,
          },
        },
      )
      const result = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(result.error ?? 'Selection could not be saved.')
      }
      setNotice('Your group meal selection was saved.')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Selection could not be saved.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function finalizeGroup() {
    if (!id || !organizerToken) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/groups/${id}/finalize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizerToken,
          phone: finalizeForm.phone,
          address: finalizeForm.address,
          notes: finalizeForm.notes,
          paymentMethod: finalizeForm.paymentMethod,
          fulfillment: {
            type: 'delivery',
            scheduledAt: null,
          },
          rewardProfileId: profileId(),
        }),
      })
      const result = (await response.json()) as {
        error?: string
        order?: {
          orderId: string
          payment?: { authorizationUrl?: string }
        }
      }
      if (!response.ok || !result.order) {
        throw new Error(result.error ?? 'Group order could not be finalized.')
      }
      if (result.order.payment?.authorizationUrl) {
        window.location.assign(result.order.payment.authorizationUrl)
        return
      }
      setNotice(`Group order finalized: ${result.order.orderId}`)
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Group order could not be finalized.',
      )
    } finally {
      setLoading(false)
    }
  }

  const participantTotal = useMemo(
    () =>
      menuItems
        .filter((item) => participantItems.includes(item.id))
        .reduce((sum, item) => sum + item.priceKobo, 0),
    [menuItems, participantItems],
  )

  if (config && !config.groupEnabled) {
    return (
      <section className="service-empty">
        <h1>Group ordering is not currently enabled.</h1>
      </section>
    )
  }

  if (!id) {
    return (
      <section className="service-section">
        <div className="service-heading">
          <span className="section-kicker">Group order</span>
          <h1>Plan a Haven meal together.</h1>
          <p>
            Create a shareable group, set an order cutoff and review every
            participant before final checkout.
          </p>
        </div>
        <form className="service-form" onSubmit={createGroup}>
          <label>
            Group title
            <input
              value={createForm.title}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Organizer name
            <input
              value={createForm.organizerName}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  organizerName: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Organizer email
            <input
              type="email"
              value={createForm.organizerEmail}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  organizerEmail: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Order cutoff
            <input
              type="datetime-local"
              value={createForm.cutoffAt}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  cutoffAt: event.target.value,
                }))
              }
              required
            />
          </label>
          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? 'Creating…' : 'Create group'}
          </button>
          {groupLinks && (
            <div className="group-review">
              <p>
                Participant link:{' '}
                <a href={groupLinks.participantUrl}>{groupLinks.participantUrl}</a>
              </p>
              <p>
                Private organizer link:{' '}
                <a href={groupLinks.organizerUrl}>{groupLinks.organizerUrl}</a>
              </p>
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
        </form>
      </section>
    )
  }

  if (shareToken && !participantToken) {
    return (
      <section className="service-section">
        <div className="service-heading">
          <span className="section-kicker">Join group order</span>
          <h1>Choose your Haven meal.</h1>
        </div>
        <form className="service-form" onSubmit={joinGroup}>
          <label>
            Your name
            <input
              value={participantName}
              onChange={(event) => setParticipantName(event.target.value)}
              required
            />
          </label>
          <button className="primary-button" type="submit" disabled={loading}>
            Join group
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </section>
    )
  }

  return (
    <section className="service-section">
      <div className="service-heading">
        <span className="section-kicker">Group order</span>
        <h1>{group?.title ?? 'Haven group'}</h1>
        {group?.cutoffAt && (
          <p>Order cutoff: {new Date(group.cutoffAt).toLocaleString()}</p>
        )}
        {group?.role === 'organizer' && (
          <p>
            Group total: {formatNaira(group.totalKobo ?? 0)}
            {group.orderStatus &&
              ` · ${group.orderStatus.statusLabel} · payment ${group.orderStatus.paymentStatus}`}
          </p>
        )}
      </div>

      {participantToken && (
        <div className="service-form">
          <h2>Your meal selection</h2>
          {menuItems.filter((item) => item.available).map((item) => (
            <label className="toggle-row" key={item.id}>
              <input
                type="checkbox"
                checked={participantItems.includes(item.id)}
                onChange={(event) =>
                  setParticipantItems((current) =>
                    event.target.checked
                      ? [...current, item.id]
                      : current.filter((id) => id !== item.id),
                  )
                }
              />
              {item.name} · {formatNaira(item.priceKobo)}
            </label>
          ))}
          <label>
            Notes
            <textarea
              value={participantNotes}
              onChange={(event) => setParticipantNotes(event.target.value)}
            />
          </label>
          <strong>Your total: {formatNaira(participantTotal)}</strong>
          <button
            className="primary-button"
            type="button"
            onClick={() => void saveParticipant()}
            disabled={loading}
          >
            Save selection
          </button>
        </div>
      )}

      {organizerToken && group && (
        <div className="group-review">
          <h2>Organizer review</h2>
          {group.participants.map((participant) => (
            <article key={participant.participantId}>
              <strong>{participant.name}</strong>
              <span>
                {participant.items.length} meal
                {participant.items.length === 1 ? '' : 's'}
              </span>
              <span>{formatNaira(participant.totalKobo)}</span>
              {participant.notes && <p>{participant.notes}</p>}
            </article>
          ))}
          <label>
            Organizer phone
            <input
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              maxLength={19}
              placeholder="080… or +234…"
              value={finalizeForm.phone}
              onChange={(event) =>
                setFinalizeForm((current) => ({
                  ...current,
                  phone: event.target.value,
                }))
              }
            />
          </label>
          <label>
            Delivery address, area and nearest landmark
            <textarea
              value={finalizeForm.address}
              onChange={(event) =>
                setFinalizeForm((current) => ({
                  ...current,
                  address: event.target.value,
                }))
              }
              placeholder="Street or estate, area, and a nearby landmark"
            />
          </label>
          <label>
            Payment method
            <select
              value={finalizeForm.paymentMethod}
              onChange={(event) =>
                setFinalizeForm((current) => ({
                  ...current,
                  paymentMethod: event.target.value,
                }))
              }
            >
              {config?.paymentMethods.map((method) => (
                <option key={method.id} value={method.id}>
                  {method.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary-button"
            type="button"
            onClick={() => void finalizeGroup()}
            disabled={loading || Boolean(group.finalizedAt)}
          >
            {group.finalizedAt ? 'Group finalized' : 'Finalize group checkout'}
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <Link className="text-link" to="/menu">Browse full menu →</Link>
    </section>
  )
}

export function RewardsPage() {
  const [balance, setBalance] = useState<{
    balance: number
    rules: {
      repeatOrderPoints: number
      pointsPerKobo: number
      redemptionKoboPerPoint: number
      expirationDays: number
    }
    ledger: Array<{
      id: string
      points: number
      type: string
      reason: string
      status: string
      createdAt: string
      expiresAt: string | null
    }>
  } | null>(null)
  const [error, setError] = useState('')

  async function load() {
    const response = await fetch(
      `/api/rewards/balance?profileId=${encodeURIComponent(profileId())}`,
    )
    const result = (await response.json()) as {
      error?: string
      balance?: typeof balance
    }
    if (!response.ok || !result.balance) {
      throw new Error(result.error ?? 'Rewards balance could not be loaded.')
    }
    return result.balance
  }

  useEffect(() => {
    let active = true
    void load()
      .then((nextBalance) => {
        if (active) setBalance(nextBalance)
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Rewards balance could not be loaded.',
        )
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <section className="service-section">
      <div className="service-heading">
        <span className="section-kicker">Haven Rewards</span>
        <h1>Your auditable rewards balance.</h1>
        <p>
          Rewards are optional and only issued by configured rules. Balances
          derive from recorded issuance, redemption, expiration and adjustments.
        </p>
      </div>
      {balance && (
        <>
          <div className="reward-balance">
            <span>Available points</span>
            <strong>{balance.balance}</strong>
          </div>
          {balance.rules.redemptionKoboPerPoint > 0 ? (
            <p>
              You can apply up to your available points at checkout for{' '}
              {formatNaira(balance.rules.redemptionKoboPerPoint)} off per point.
            </p>
          ) : (
            <p>Point redemption is not currently configured.</p>
          )}
          <div className="reward-ledger">
            <h2>Transaction ledger</h2>
            {balance.ledger.map((entry) => (
              <article key={entry.id}>
                <strong>{entry.type}</strong>
                <span>{entry.points} points · {entry.status}</span>
                <small>{entry.reason}</small>
                <small>{new Date(entry.createdAt).toLocaleString()}</small>
                {entry.expiresAt && (
                  <small>Expires {new Date(entry.expiresAt).toLocaleString()}</small>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function RewardsAdminPanel() {
  const [token, setToken] = useState('')
  const [rules, setRules] = useState({
    repeatOrderPoints: 10,
    pointsPerKobo: 0,
    redemptionKoboPerPoint: 0,
    expirationDays: 365,
  })
  const [profileIdValue, setProfileIdValue] = useState('')
  const [points, setPoints] = useState('')
  const [reason, setReason] = useState('')
  const [ledger, setLedger] = useState<Array<{
    id: string
    points: number
    type: string
    reason: string
    actor: string
    createdAt: string
    expiresAt: string | null
  }>>([])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function load() {
    setError('')
    try {
      const response = await fetch('/api/rewards/admin/rules', {
        headers: { 'x-haven-admin-token': token },
      })
      const result = (await response.json()) as {
        error?: string
        rules?: typeof rules
      }
      if (!response.ok || !result.rules) {
        throw new Error(result.error ?? 'Reward rules could not be loaded.')
      }
      setRules(result.rules)
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Reward rules could not be loaded.',
      )
    }
  }

  async function saveRules() {
    setError('')
    try {
      const response = await fetch('/api/rewards/admin/rules', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-haven-admin-token': token,
        },
        body: JSON.stringify(rules),
      })
      const result = (await response.json()) as {
        error?: string
        rules?: typeof rules
      }
      if (!response.ok || !result.rules) {
        throw new Error(result.error ?? 'Reward rules could not be saved.')
      }
      setRules(result.rules)
      setNotice('Reward rules saved.')
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Reward rules could not be saved.',
      )
    }
  }

  async function ledgerAction(action: 'issue' | 'adjust' | 'expire') {
    setError('')
    try {
      const response = await fetch(`/api/rewards/admin/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-haven-admin-token': token,
        },
        body: JSON.stringify({
          profileId: profileIdValue,
          points: action === 'expire' ? undefined : Number(points),
          reason,
        }),
      })
      const result = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(result.error ?? 'Reward ledger action failed.')
      }
      setNotice(`Reward ${action} recorded.`)
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Reward ledger action failed.',
      )
    }
  }

  async function loadLedger() {
    setError('')
    try {
      const response = await fetch(
        `/api/rewards/admin/ledger/${encodeURIComponent(profileIdValue)}`,
        { headers: { 'x-haven-admin-token': token } },
      )
      const result = (await response.json()) as {
        error?: string
        balance?: { ledger: typeof ledger }
      }
      if (!response.ok || !result.balance) {
        throw new Error(result.error ?? 'Rewards ledger could not be loaded.')
      }
      setLedger(result.balance.ledger)
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Rewards ledger could not be loaded.',
      )
    }
  }

  return (
    <div className="admin-panel rewards-admin">
      <h2>Rewards administration</h2>
      <p>
        Configure rule values and record auditable issuance, adjustment and
        expiration entries. No artificial balance is created.
      </p>
      <label>
        Server admin token
        <input
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      <button type="button" onClick={() => void load()}>
        Load reward rules
      </button>
      <label>
        Repeat-order points
        <input
          type="number"
          min="0"
          value={rules.repeatOrderPoints}
          onChange={(event) =>
            setRules((current) => ({
              ...current,
              repeatOrderPoints: Number(event.target.value),
            }))
          }
        />
      </label>
      <label>
        Points per 1,000 kobo
        <input
          type="number"
          min="0"
          value={rules.pointsPerKobo}
          onChange={(event) =>
            setRules((current) => ({
              ...current,
              pointsPerKobo: Number(event.target.value),
            }))
          }
        />
      </label>
      <label>
        Kobo discount per point
        <input
          type="number"
          min="0"
          value={rules.redemptionKoboPerPoint}
          onChange={(event) =>
            setRules((current) => ({
              ...current,
              redemptionKoboPerPoint: Number(event.target.value),
            }))
          }
        />
      </label>
      <label>
        Expiration days
        <input
          type="number"
          min="1"
          value={rules.expirationDays}
          onChange={(event) =>
            setRules((current) => ({
              ...current,
              expirationDays: Number(event.target.value),
            }))
          }
        />
      </label>
      <button type="button" onClick={() => void saveRules()}>
        Save reward rules
      </button>
      <div className="reward-admin-actions">
        <label>
          Profile identifier
          <input
            value={profileIdValue}
            onChange={(event) => setProfileIdValue(event.target.value)}
          />
        </label>
        <label>
          Points
          <input
            type="number"
            value={points}
            onChange={(event) => setPoints(event.target.value)}
          />
        </label>
        <label>
          Reason
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <button type="button" onClick={() => void ledgerAction('issue')}>
          Issue
        </button>
        <button type="button" onClick={() => void ledgerAction('adjust')}>
          Adjust
        </button>
        <button type="button" onClick={() => void ledgerAction('expire')}>
          Expire
        </button>
        <button type="button" onClick={() => void loadLedger()}>
          Load profile ledger
        </button>
      </div>
      {ledger.length > 0 && (
        <div className="reward-ledger">
          {ledger.map((entry) => (
            <article key={entry.id}>
              <strong>{entry.type} · {entry.points} points</strong>
              <small>{entry.reason}</small>
              <small>By {entry.actor} · {new Date(entry.createdAt).toLocaleString()}</small>
              {entry.expiresAt && (
                <small>Expires {new Date(entry.expiresAt).toLocaleString()}</small>
              )}
            </article>
          ))}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
