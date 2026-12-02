import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePage, normalizeTransaction, parseCents, transactionKey } from '../src/index.js'

const record = { connectionId: 'connection', accountId: 'account', transactionId: 'tx1', date: '2024-02-29', description: ' Supplier ', amount: '-12.34', currency: 'USD', status: 'posted' }

test('parses decimal strings exactly and supports negative amounts', () => {
  assert.equal(parseCents('100.1', 'USD'), 10010)
  assert.equal(parseCents('-0.01', 'CAD'), -1)
  assert.equal(parseCents('-0.00', 'USD'), 0)
  assert.equal(parseCents('90071992547409.91', 'USD'), Number.MAX_SAFE_INTEGER)
})

test('rejects precision loss, unsupported currencies, malformed and unsafe values', () => {
  for (const amount of ['0.001', '1e3', '1.', '+1', '01.00', ' 1.00', '90071992547409.92', '9'.repeat(1000), 1.2]) assert.throws(() => parseCents(amount, 'USD'))
  assert.throws(() => parseCents('1.00', 'JPY'))
})

test('validates and normalizes provider-adapted fields', () => {
  const tx = normalizeTransaction(record)
  assert.equal(tx.amountCents, -1234)
  assert.equal(tx.description, 'Supplier')
  assert.throws(() => normalizeTransaction({ ...record, date: '2023-02-29' }))
  assert.throws(() => normalizeTransaction({ ...record, status: 'unknown' }))
  assert.throws(() => normalizeTransaction({ ...record, transactionId: '' }))
})

test('deduplicates only identical provider identities without collapsing similar transactions', () => {
  const rows = normalizePage([record, record, { ...record, transactionId: 'tx2' }])
  assert.equal(rows.length, 2)
  assert.notEqual(transactionKey(rows[0]), transactionKey(rows[1]))
  assert.notEqual(transactionKey({ ...record, connectionId: 'a:b', accountId: 'c' }), transactionKey({ ...record, connectionId: 'a', accountId: 'b:c' }))
  assert.throws(() => normalizePage([record, { ...record, amount: '-12.35' }]), /Conflicting/)
})
