import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlaidTransactionsClient } from '../src/plaid.js'

const ok = (body) => ({ ok: true, json: async () => body })

test('Link requests only US transactions and rejects custom hosts', async () => {
  let call
  const client = createPlaidTransactionsClient({ clientId: 'id', secret: 'secret', fetchImpl: async (url, options) => { call = { url, body: JSON.parse(options.body), redirect: options.redirect }; return ok({ link_token: 'link' }) } })
  assert.equal(await client.createLinkToken('user'), 'link')
  assert.deepEqual(call.body.products, ['transactions'])
  assert.deepEqual(call.body.country_codes, ['US'])
  assert.equal(call.url, 'https://sandbox.plaid.com/link/token/create')
  assert.equal(call.redirect, 'error')
  assert.throws(() => createPlaidTransactionsClient({ clientId: 'id', secret: 'x', environment: 'https://evil.test' }))
})

test('sync restarts from original cursor after a pagination mutation and returns all changes', async () => {
  const cursors = []
  const responses = [ok({added:[{transaction_id:'old'}],modified:[],removed:[],next_cursor:'page',has_more:true}), {ok:false,json:async()=>({error_code:'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'})}, ok({added:[{transaction_id:'new'}],modified:[],removed:[],next_cursor:'page2',has_more:true}), ok({added:[],modified:[{transaction_id:'m'}],removed:[{transaction_id:'r'}],next_cursor:'done',has_more:false})]
  const client = createPlaidTransactionsClient({clientId:'id',secret:'secret',fetchImpl:async (_url, opts) => { cursors.push(JSON.parse(opts.body).cursor); return responses.shift() }})
  const result = await client.sync('token', 'start')
  assert.deepEqual(cursors, ['start','page','start','page2'])
  assert.deepEqual(result, {added:[{transaction_id:'new'}],modified:[{transaction_id:'m'}],removed:[{transaction_id:'r'}],nextCursor:'done'})
})

test('sync rejects repeated cursor and never returns partial pages', async () => {
  const client = createPlaidTransactionsClient({clientId:'id',secret:'secret',fetchImpl:async () => ok({added:[],modified:[],removed:[],next_cursor:'same',has_more:true})})
  await assert.rejects(client.sync('token','same'), /repeated cursor/)
})
