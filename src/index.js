/**
 * Parse a signed USD or CAD decimal amount to integer cents without floating
 * point arithmetic. The sign convention is positive money in, negative out.
 * Provider adapters must explicitly convert their own sign convention.
 */
export function parseCents(amount, currency) {
  if (currency !== 'USD' && currency !== 'CAD') throw new Error('Only USD and CAD amounts are supported')
  if (typeof amount !== 'string' || amount.length > 32 || !/^-?(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amount)) {
    throw new Error('Amount must be a decimal string with at most two decimal places')
  }
  const negative = amount.startsWith('-')
  const [whole, fraction = ''] = (negative ? amount.slice(1) : amount).split('.')
  const absolute = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  if (absolute > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Amount exceeds the safe integer range')
  return absolute === 0n ? 0 : Number(negative ? -absolute : absolute)
}

function identifier(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || value !== value.trim()) {
    throw new Error(`${label} must be a nonempty identifier`)
  }
  return value
}

function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Date must use YYYY-MM-DD')
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('Date must be a valid calendar date')
  return value
}

/** Validate one provider-adapted transaction. No bank credentials are accepted. */
export function normalizeTransaction(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Transaction must be an object')
  const connectionId = identifier(input.connectionId, 'Connection ID')
  const accountId = identifier(input.accountId, 'Account ID')
  const transactionId = identifier(input.transactionId, 'Transaction ID')
  if (input.status !== 'pending' && input.status !== 'posted') throw new Error('Status must be pending or posted')
  if (typeof input.description !== 'string' || !input.description.trim() || input.description.length > 1000) throw new Error('Description is required')
  return {
    connectionId,
    accountId,
    transactionId,
    date: dateOnly(input.date),
    description: input.description.trim(),
    amountCents: parseCents(input.amount, input.currency),
    currency: input.currency,
    status: input.status,
  }
}

/** Composite identity; encoding avoids delimiter collisions. Scope it to the owner in storage. */
export function transactionKey(transaction) {
  return JSON.stringify([
    identifier(transaction.connectionId, 'Connection ID'),
    identifier(transaction.accountId, 'Account ID'),
    identifier(transaction.transactionId, 'Transaction ID'),
  ])
}

/**
 * Deduplicate repeated provider IDs in a single page. Conflicts must be resolved
 * explicitly, rather than silently discarding different transaction values.
 */
export function normalizePage(records) {
  if (!Array.isArray(records)) throw new Error('Transactions must be an array')
  const byKey = new Map()
  for (const record of records) {
    const transaction = normalizeTransaction(record)
    const key = transactionKey(transaction)
    const previous = byKey.get(key)
    if (previous && JSON.stringify(previous) !== JSON.stringify(transaction)) throw new Error('Conflicting records have the same transaction identity')
    byKey.set(key, transaction)
  }
  return [...byKey.values()]
}
