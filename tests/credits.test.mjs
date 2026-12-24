import { newDevice, signRequest } from '../lib/device.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ledger, dollar, hold } from '../broker/ledger.mjs'
import { brief, metered } from '../broker/brief.mjs'
import { service } from '../broker/server.mjs'
import { creditClient } from '../lib/credits.mjs'

const redeem = (db, code) => db.redeem(code, newDevice().publicKey)
function fixture(t, budget = 40) {
  const dir = mkdtempSync(join(tmpdir(), 'credits-'))
  let time = Date.now()
  const config = { dir, budget, now: () => time }
  const db = ledger(config)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    db,
    dir,
    config,
    advance: (n) => {
      time += n
    },
  }
}
const minute = 60001,
  day = 86400001,
  job = 'greenhouse:example:33'
test('budget allocation is capped, invites expire and rotate without new grants or reusable raw secrets', (t) => {
  const { db, dir, advance } = fixture(t, 20)
  const code = db.invite('u1')
  assert.throws(() => db.invite('U1'))
  assert.throws(() => db.invite('u2'), /budget/)
  advance(day)
  assert.throws(() => redeem(db, code))
  const replacement = db.invite('u1', true)
  const { token, remaining } = redeem(db, replacement)
  assert.equal(remaining, 20 * dollar)
  assert.throws(() => redeem(db, replacement))
  const path = join(dir, 'credits.sqlite')
  assert.equal(statSync(path).mode & 0o777, 0o600)
  for (const raw of [code, replacement, token]) assert.equal(readFileSync(path).includes(raw), false)
  advance(30 * day)
  assert.throws(() => db.balance(token))
  const fresh = redeem(db, db.invite('u1', true))
  db.revoke('u1')
  assert.throws(() => db.balance(fresh.token))
  assert.equal(db.list().allocated, 20 * dollar)
})
test('no default budget and no charging after lowering cap', (t) => {
  const { db, config } = fixture(t)
  const token = redeem(db, db.invite('abc')).token
  const paused = ledger({ ...config, budget: undefined })
  try {
    assert.throws(() => paused.invite('x'), /budget/)
    assert.throws(() => paused.reserve(token, randomUUID(), job), /budget/)
  } finally {
    paused.close()
  }
})
test('parallel connections, retries, exhaustion and a single owner-approved refill', (t) => {
  const { db, config, advance } = fixture(t, 25)
  const second = ledger(config)
  t.after(() => second.close())
  const { token } = redeem(db, db.invite('u1'))
  const nonce = randomUUID(),
    seat = db.reserve(token, nonce, job)
  assert.throws(() => second.reserve(token, randomUUID(), job), /progress/)
  assert.throws(() => second.reserve(token, nonce, job), /already/)
  assert.throws(() => second.request(token))
  db.settle(seat, null)
  assert.equal(second.balance(token).remaining, 20 * dollar - hold)
  assert.throws(() => second.settle(seat, 0))
  for (let i = 1; i < 2000; i++) {
    advance(i % 100 === 0 ? day : minute)
    db.settle(db.reserve(token, randomUUID(), job), hold)
  }
  assert.throws(() => db.reserve(token, randomUUID(), job), /enough credit/)
  assert.equal(db.request(token).pending, true)
  assert.throws(() => second.request(token))
  db.decide(1, null)
  assert.throws(() => db.request(token))
  advance(day)
  db.request(token)
  assert.throws(() => db.decide(2, 6), /budget/)
  second.decide(2, 5)
  assert.throws(() => db.decide(2, 1))
  assert.equal(db.balance(token).remaining, 5 * dollar)
})
test('server meters fixed public data only and fails closed on ambiguous outcomes', async (t) => {
  const { db, advance } = fixture(t)
  const { token } = redeem(db, db.invite('u1'))
  const opts = { live: true, key: 'dummy-key' }
  const run = (options = {}, id = job) =>
    brief(db, token, { job: id, nonce: randomUUID() }, { ...opts, ...options })
  const listing = () =>
    Response.json({ id: 33, title: 'Analyst', content: 'Public requirements '.repeat(1000) })
  let calls = 0
  const send = async (url, options) => {
    calls++
    assert.equal(options.redirect, 'error')
    if (url.includes('boards-api.')) {
      assert.equal(options.headers, undefined)
      return listing()
    }
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const body = JSON.parse(options.body)
    assert.equal(body.store, false)
    assert.equal(body.tools.length, 0)
    assert.equal(body.max_output_tokens, 700)
    assert.equal(options.headers.Authorization, 'Bearer dummy-key')
    assert.ok(Buffer.byteLength(body.input) <= 6403)
    return Response.json({
      model: body.model,
      status: 'completed',
      usage: { input_tokens: 1000, output_tokens: 100, input_tokens_details: { cached_tokens: 200 } },
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Checklist' }] }],
    })
  }
  await assert.rejects(run({ send, live: false }), /paused/)
  await assert.rejects(run({ send }, 'greenhouse:../../localhost:33'), /supported/)
  assert.equal(calls, 0)
  assert.equal(metered({ input_tokens: 1, output_tokens: -1 }), null)
  assert.equal((await run({ send })).charge, 1065)
  assert.equal(calls, 2)
  advance(minute)
  await assert.rejects(
    run({
      send: () => {
        throw Error('credential')
      },
    }),
    /No charge/,
  )
  assert.equal(db.balance(token).remaining, 20 * dollar - 1065)
  await assert.rejects(
    run({
      send: async (url) =>
        url.includes('boards-api') ? listing() : Response.json({ error: 'dummy-key' }, { status: 500 }),
    }),
    /reserved/,
  )
  assert.equal(db.balance(token).remaining, 20 * dollar - 1065 - hold)
  advance(minute)
  assert.throws(() => db.settle(db.reserve(token, randomUUID(), job), hold + 1), /paused/)
  assert.throws(() => db.reserve(token, randomUUID(), job), /paused/)
})
test('local bridge keeps account token out of browser, rejects provider keys, arbitrary prompts and untrusted origins', async (t) => {
  const { db, dir } = fixture(t)
  const server = service(db)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const client = creditClient(dir, { view: (id) => ({ id }) }, 'https://sponsor.test', (target, options) =>
    fetch(target.replace('https://sponsor.test', url), options),
  )
  const call = (op, code, id = 'first') => client({ op, id, code })
  await assert.rejects(call('redeem', 'sk-not-a-key'), /invite code/)
  const info = await call('redeem', db.invite('test'))
  assert.equal(info.remaining, 20 * dollar)
  assert.equal(info.token, undefined)
  assert.equal((await call('balance')).connected, true)
  assert.equal((await call('balance', undefined, 'second')).connected, false)
  const post = (path, body, headers = {}) =>
    fetch(url + '/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  assert.equal((await post('approve', {})).status, 404)
  assert.equal((await post('balance', {}, { Origin: 'https://other.test' })).status, 404)
  assert.equal((await post('balance', {})).status, 400)
  assert.equal((await post('brief', { job, nonce: randomUUID(), prompt: 'abuse' })).status, 400)
  assert.equal((await post('redeem', { code: 'x'.repeat(1025) })).status, 413)
  db.revoke('test')
  const expired = await call('balance')
  assert.equal(expired.expired, true)
  assert.equal(expired.connected, false)
  await call('forget')
  assert.equal((await call('balance')).connected, false)
})

test('repeated failures pause use and only unresolved charges can be reconciled once', (t) => {
  const { db, advance } = fixture(t)
  const { token } = redeem(db, db.invite('one'))
  const stalled = db.reserve(token, randomUUID(), job)
  assert.throws(() => db.reconcile(stalled.id, stalled.nonce, 0), /unresolved/)
  advance(2 * minute)
  for (let i = 0; i < 2; i++) {
    db.settle(db.reserve(token, randomUUID(), job), null)
    advance(minute)
  }
  assert.throws(() => db.reserve(token, randomUUID(), job), /provider failures/)
  assert.throws(() => db.reconcile(stalled.id, stalled.nonce, -1), /verified/)
  db.reconcile(stalled.id, stalled.nonce, 300)
  assert.throws(() => db.reconcile(stalled.id, stalled.nonce, 0), /unresolved/)
  assert.equal(db.balance(token).remaining, 20 * dollar - 2 * hold - 300)
  db.settle(db.reserve(token, randomUUID(), job), 100)
})

test('a stolen token, wrong device, replay, changed payload and stale proof cannot spend', async (t) => {
  const { db, config } = fixture(t)
  const device = newDevice()
  const code = db.invite('device')
  assert.throws(() => db.redeem(code, 'not a public key'), /device/)
  const { token } = db.redeem(code, device.publicKey)
  const payload = JSON.stringify({ job, nonce: randomUUID() })
  const sign = (key = device, at = config.now()) => signRequest({ ...key, token }, '/brief', payload, at)
  const valid = sign()
  const check = (headers, body = payload) => db.authenticate(token, '/brief', body, headers)
  assert.throws(() => check({}), /verification/)
  assert.throws(() => check(sign(newDevice())), /verification/)
  assert.throws(() => check(sign(device, config.now() - 200000)), /verification/)
  assert.throws(() => check(valid, payload + ' '), /verification/)
  assert.throws(() => db.authenticate(token, '/request', payload, valid), /verification/)
  check(valid)
  assert.throws(() => check(valid), /Duplicate/)
  db.revoke('device')
  assert.throws(() => check(sign()), /denied/)
})
test('rolling sponsor limit is shared across users and emergency pause survives restart', (t) => {
  const { db, config, advance } = fixture(t)
  const a = redeem(db, db.invite('a')).token,
    b = redeem(db, db.invite('b')).token
  const owner = ledger(config)
  try {
    owner.pause(true)
    assert.throws(() => db.reserve(a, randomUUID(), job), /paused/)
    assert.equal(db.list().paused, true)
    owner.pause(false)
    for (let i = 0; i < 100; i++) {
      const spot = db.reserve(a, randomUUID(), job)
      db.settle(spot, hold)
      advance(minute)
    }
    assert.equal(owner.list().spent24h, dollar)
    assert.throws(() => db.reserve(b, randomUUID(), job), /daily ceiling/)
    advance(day)
    db.settle(db.reserve(b, randomUUID(), job), 1)
  } finally {
    owner.close()
  }
})

test('only explicit hosted mode can expose the broker and it requires a persistent volume', async () => {
  const { settings } = await import('../broker/hosting.mjs')
  assert.deepEqual(settings({ PORT: '8888' }), { host: '127.0.0.1', port: 4250 })
  const config = { FIELDAPPLY_HOSTED: 'railway', PORT: '8080' }
  assert.throws(() => settings(config), /persistent/)
  config.RAILWAY_VOLUME_MOUNT_PATH = '/data'
  assert.deepEqual(settings(config), { host: '0.0.0.0', port: 8080, dir: '/data/fieldapply' })
  assert.throws(() => settings({ ...config, PORT: 'something' }), /port/)
})
test('signed client to owner to mock provider returns a metered brief without forwarding secrets or answers', async (t) => {
  const { db, dir } = fixture(t)
  const providerKey = 'fake-server-credential'
  let count = 0
  const server = service(db, {
    live: true,
    key: providerKey,
    send: async (url, init) => {
      if (url.startsWith('https://boards-api.greenhouse.io/')) {
        assert.equal(init.headers, undefined)
        return Response.json({ id: 33, title: 'Engineer', content: 'React experience.' })
      }
      assert.equal(url, 'https://api.openai.com/v1/responses')
      assert.equal(init.headers.Authorization, 'Bearer ' + providerKey)
      const { input, model } = JSON.parse(init.body)
      assert.equal(input, 'Engineer\nReact experience.')
      count++
      return Response.json({
        model,
        status: 'completed',
        usage: { input_tokens: 100, output_tokens: 50 },
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'Verify React experience.' }] }],
      })
    },
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  assert.deepEqual(await (await fetch(base + '/healthz')).json(), { ok: true })
  const engine = {
    view: (id) => ({ id }),
    action: async () => ({
      id: job,
      kind: 'greenhouse',
      description: 'private local copy',
      approval: { email: 'private@example.invalid' },
    }),
  }
  const client = creditClient(dir, engine, 'https://sponsor.test', (url, options) =>
    fetch(url.replace('https://sponsor.test', base), options),
  )
  const run = (op, code) => client({ id: 'user', op, code, jobId: job })
  await run('redeem', db.invite('person'))
  const result = await run('brief')
  assert.equal(result.text, 'Verify React experience.')
  assert.equal(result.charge, 300)
  assert.equal(result.remaining, 20 * dollar - 300)
  assert.doesNotMatch(JSON.stringify(result), /fake-server|private|token|fa_/)
  await assert.rejects(run('brief'), /minute/)
  db.pause(true)
  await assert.rejects(run('brief'), /paused/)
  assert.equal(count, 1)
})
