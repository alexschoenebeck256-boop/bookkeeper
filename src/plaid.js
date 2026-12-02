// Plaid requests are restricted to the endpoints and hosts below. Call only on a server.
const hosts = Object.freeze({ sandbox: 'https://sandbox.plaid.com', production: 'https://production.plaid.com' })

export function createPlaidTransactionsClient({ clientId, secret, environment = 'sandbox', fetchImpl = fetch }) {
  if (!clientId || !secret || !Object.hasOwn(hosts, environment)) throw new Error('Plaid client ID, secret, and a supported environment are required')
  async function post(path, body) {
    const response = await fetchImpl(`${hosts[environment]}${path}`, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, secret, ...body }),
    })
    let data
    try { data = await response.json() } catch { throw new Error('Plaid returned an invalid response') }
    if (!response.ok) {
      const error = new Error('Plaid request failed')
      error.code = typeof data.error_code === 'string' ? data.error_code : 'PLAID_ERROR'
      throw error
    }
    return data
  }
  return Object.freeze({
    // The host must authenticate the user before calling this function. No transfer product is requested.
    async createLinkToken(userId) {
      if (typeof userId !== 'string' || !userId || userId.length > 128) throw new Error('User ID is required')
      const data = await post('/link/token/create', { user: { client_user_id: userId }, client_name: 'Bookkeeping', products: ['transactions'], country_codes: ['US'], language: 'en' })
      if (typeof data.link_token !== 'string' || !data.link_token) throw new Error('Plaid did not return a link token')
      return data.link_token
    },
    async exchangePublicToken(publicToken) {
      if (typeof publicToken !== 'string' || !publicToken) throw new Error('Public token is required')
      const data = await post('/item/public_token/exchange', { public_token: publicToken })
      if (typeof data.access_token !== 'string' || !data.access_token || typeof data.item_id !== 'string' || !data.item_id) throw new Error('Plaid did not return an item')
      return { accessToken: data.access_token, itemId: data.item_id }
    },
    // Apply all returned pages and the next cursor atomically; never persist a cursor on partial failure.
    async sync(accessToken, cursor = '') {
      if (typeof accessToken !== 'string' || !accessToken || typeof cursor !== 'string') throw new Error('Access token and cursor are invalid')
      for (let attempt = 0; attempt < 3; attempt++) {
        let next = cursor
        const added = [], modified = [], removed = []
        try {
          for (let page = 0; page < 1000; page++) {
            const data = await post('/transactions/sync', { access_token: accessToken, ...(next ? { cursor: next } : {}), count: 500 })
            if (!Array.isArray(data.added) || !Array.isArray(data.modified) || !Array.isArray(data.removed) || typeof data.next_cursor !== 'string' || !data.next_cursor || typeof data.has_more !== 'boolean') throw new Error('Plaid returned an invalid transaction page')
            if (data.has_more && data.next_cursor === next) throw new Error('Plaid returned a repeated cursor')
            added.push(...data.added); modified.push(...data.modified); removed.push(...data.removed)
            next = data.next_cursor
            if (!data.has_more) return { added, modified, removed, nextCursor: next }
          }
          throw new Error('Plaid pagination limit exceeded')
        } catch (error) {
          if (error?.code !== 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' || attempt === 2) throw error
        }
      }
      throw new Error('Plaid sync failed')
    },
  })
}
