import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGiftManager, createGroupManager } from './gift-group.js'

function temporaryStore(t) {
  const directory = mkdtempSync(join(tmpdir(), 'haven-orders-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

function giftInput() {
  return {
    orderId: 'HAV-ORDER-1',
    recipientName: 'Gift Recipient',
    recipientPhone: '+234 801 234 5678',
    recipientAddress: '1 Haven Street',
    scheduledAt: new Date(Date.now() + 86400000).toISOString(),
    message: 'Enjoy your meal',
  }
}

function groupInput() {
  return {
    title: 'Team lunch',
    organizerName: 'Organizer',
    organizerEmail: 'organizer@example.com',
    cutoffAt: new Date(Date.now() + 86400000).toISOString(),
  }
}

test('gift tracking requires a secret and returns no recipient details', (t) => {
  const filePath = join(temporaryStore(t), 'gifts.json')
  const manager = createGiftManager({ filePath })
  const { gift, trackingToken } = manager.create(giftInput())

  assert.equal(manager.get(gift.giftId), null)
  assert.equal(manager.get(gift.giftId, 'wrong-token'), null)
  assert.deepEqual(manager.get(gift.giftId, trackingToken), gift)
  assert.equal('recipientName' in gift, false)
  assert.equal('recipientAddress' in gift, false)
  assert.equal('message' in gift, false)

  const restored = createGiftManager({ filePath })
  assert.deepEqual(restored.get(gift.giftId, trackingToken), gift)
  assert.throws(
    () => manager.validate({ ...giftInput(), scheduledAt: 'not-a-date' }),
    /future date and time/i,
  )
})

test('group permissions are scoped and the organizer can retry checkout', (t) => {
  const filePath = join(temporaryStore(t), 'groups.json')
  const manager = createGroupManager({ filePath })
  const created = manager.create(groupInput())
  const { participant } = manager.join(
    created.groupId,
    created.shareToken,
    'Participant',
  )
  const selection = [
    { id: 1, quantity: 1, extras: [], modifiers: {} },
  ]
  manager.updateParticipant(
    created.groupId,
    participant.participantId,
    participant.participantToken,
    { items: selection, notes: 'No onions' },
  )

  assert.throws(
    () => manager.get(created.groupId, 'invalid-token'),
    /permission/i,
  )
  assert.equal(
    manager.get(created.groupId, participant.participantToken).participants
      .length,
    1,
  )
  assert.equal(
    manager.get(created.groupId, participant.participantToken).orderId,
    null,
  )
  assert.throws(
    () =>
      manager.updateParticipant(
        created.groupId,
        participant.participantId,
        created.organizerToken,
        { items: selection },
      ),
    /permission/i,
  )

  const finalized = manager.finalize(created.groupId, created.organizerToken)
  assert.deepEqual(finalized.items, selection)
  assert.throws(
    () =>
      manager.updateParticipant(
        created.groupId,
        participant.participantId,
        participant.participantToken,
        { items: [] },
      ),
    /closed/i,
  )
  manager.cancelFinalize(created.groupId, created.organizerToken)
  manager.finalize(created.groupId, created.organizerToken)
  manager.setOrderId(created.groupId, created.organizerToken, 'HAV-FINAL')

  const restored = createGroupManager({ filePath })
  assert.equal(
    restored.get(created.groupId, created.organizerToken).orderId,
    'HAV-FINAL',
  )
  assert.equal(
    restored.get(created.groupId, participant.participantToken).orderId,
    null,
  )
})

test('participants cannot join after cutoff, while organizers can finalize', () => {
  const originalNow = Date.now
  const start = originalNow()
  Date.now = () => start
  try {
    const manager = createGroupManager()
    const created = manager.create({
      ...groupInput(),
      cutoffAt: new Date(start + 1000).toISOString(),
    })
    const { participant } = manager.join(
      created.groupId,
      created.shareToken,
      'Participant',
    )
    manager.updateParticipant(
      created.groupId,
      participant.participantId,
      participant.participantToken,
      { items: [{ id: 1, quantity: 1, extras: [], modifiers: {} }] },
    )
    Date.now = () => start + 2000
    assert.throws(
      () => manager.join(created.groupId, created.shareToken, 'Late'),
      /cutoff/i,
    )
    assert.equal(
      manager.finalize(created.groupId, created.organizerToken).items.length,
      1,
    )
  } finally {
    Date.now = originalNow
  }
})
