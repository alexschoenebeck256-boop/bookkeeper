# Bookkeeping transaction core

A small, provider-independent library for validating transaction records and preparing them for a bookkeeping system. The included server-side Plaid adapter can create a US Transactions-only Link token, exchange the resulting public token, and fetch incremental transaction changes. This is a library, not a complete bookkeeping application: a secure host, credential storage, scheduling, persistence, and reconciliation are required before automatic import works. It does not initiate payments or transfers.

## Requirements and checks

Node.js 20 or newer; no runtime dependencies. Run `npm test`.

## Use

```js
import { normalizePage } from '@trades-bookkeeping/core'

const transactions = normalizePage([{
  connectionId: 'provider-connection',
  accountId: 'provider-account',
  transactionId: 'provider-transaction',
  date: '2026-01-15',
  description: 'Materials',
  amount: '-23.45', // positive = money in; negative = money out
  currency: 'USD',
  status: 'posted',
}])
```

Amounts must be decimal strings and are converted to integer cents without floating-point arithmetic. Only USD and CAD are supported; unsupported currencies are rejected. Provider adapters must explicitly translate their source's sign convention, preserve stable IDs and map the correct transaction date. Pending transactions are identified but not automatically reconciled with posted transactions.

`normalizePage` eliminates identical records with the same connection, account, and transaction IDs and rejects conflicts. It intentionally does not merge records by amount, date, or description. Persistent storage must additionally scope identities to the signed-in owner, enforce uniqueness atomically across pages and syncs, and handle provider updates, removals, and pending-to-posted transitions. Transfers between owned accounts and payments already represented by invoices must be reconciled explicitly to avoid double counting.

## Security and availability

This library neither provides authentication nor verifies a provider's permissions. The Plaid adapter requests only the Transactions product and exposes no payment or transfer endpoints. Configure the Plaid account and institution permissions accordingly; the code alone cannot guarantee how an independently configured provider account may be used. A host integration must request transaction-only permissions from its selected provider, protect tokens server-side, and avoid any transfer or payment initiation APIs. Availability, history, and update timing depend on the provider and financial institution. Never commit credentials or transaction data to a public repository.

## License

MIT. See [LICENSE](LICENSE).

## Plaid integration

Import `createPlaidTransactionsClient` from `@trades-bookkeeping/core/plaid` on the server only. Supply `clientId`, `secret`, and `environment` (`sandbox` by default or `production`). `createLinkToken(userId)` requests US transaction access; run Plaid Link in the host and pass its public token to `exchangePublicToken`. Encrypt and store the returned access token server-side, scoped to the authenticated owner. Never return access tokens or Plaid secrets to the browser or logs.

Call `sync(accessToken, cursor)` from a secure worker. Persist all added, modified and removed records and the returned cursor together in one atomic operation; do not advance a cursor after partial failure. The adapter retries pagination mutations from the original cursor and returns raw Plaid transaction data, not normalized ledger entries. Plaid amounts use their own sign convention and must be translated. Arrange an authenticated scheduled sync or verified webhooks, handle pending-to-posted transitions and removed transactions, and reconcile imported payments with invoices and transfers before including them in totals. Disconnect and consent-revocation handling must be implemented by the host.

Sandbox credentials and a Plaid account are required to test a real connection. No live connection or transfer permission is configured by this repository.
