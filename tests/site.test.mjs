import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { service } from '../broker/server.mjs'
import { signupSettings } from '../broker/signup.mjs'
import { ledger, dollar, hold } from '../broker/ledger.mjs'
import { creditClient } from '../lib/credits.mjs'
import { newDevice } from '../lib/device.mjs'
import { browser, closeBrowser } from '../lib/browser.mjs'
import { start } from '../server.mjs'

const origin = 'https://sponsor.example'
const env = {
  FIELDAPPLY_PUBLIC_SIGNUP: 'yes',
  FIELDAPPLY_PUBLIC_ORIGIN: origin,
  GOOGLE_CLIENT_ID: 'web.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'fake-google-secret',
  TURNSTILE_SITE_KEY: 'mock-public-key',
  TURNSTILE_SECRET_KEY: 'fake-turnstile-secret',
}
// The real broker on a loopback port, with Google and Cloudflare answered here.
async function site(t, { open = true, ...limits } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fa-site-'))
  const state = { offset: 0, person: { sub: '101', email_verified: true, email: 'someone@example.invalid' } }
  const db = ledger({ dir, budget: 40, ...limits, now: () => Date.now() + state.offset })
  const identityProvider = async (url) =>
    Response.json(
      url.includes('siteverify')
        ? { success: true, hostname: 'sponsor.example', action: 'fieldapply_signup' }
        : url.includes('/token')
          ? { access_token: 'fake-google-token' }
          : state.person,
    )
  const server = service(db, { signup: open ? signupSettings(env) : null, identityProvider })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.close()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return Object.assign(state, { db, url: 'http://127.0.0.1:' + server.address().port })
}
test('The home page stays readable, focusable and uncut at every width', async (t) => {
  const { url } = await site(t)
  const page = await (await browser()).newPage({ colorScheme: 'light' })
  t.after(closeBrowser)
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort())
  for (const width of [360, 768, 900, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(url + '/')
    const cut = await page.evaluate(() => {
      const inner = document.querySelector('.demo img').getBoundingClientRect()
      const outer = document.querySelector('.demo:has(img)').getBoundingClientRect()
      return Math.max(inner.right - outer.right, outer.left - inner.left, inner.bottom - outer.bottom)
    })
    assert.ok(cut <= 1, width + ' cuts ' + cut)
  }
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const ring = await page.evaluate(() => {
    const { outlineColor, outlineStyle } = getComputedStyle(document.activeElement)
    return [document.activeElement.textContent, outlineColor, outlineStyle]
  })
  assert.deepEqual(ring, ['See how to start', 'rgb(255, 255, 255)', 'solid'])
  await page.close()
})
test('The home page only promises to bring required questions to you', async (t) => {
  const { url } = await site(t)
  const body = await (await fetch(url + '/')).text()
  assert.match(body, /Any other required question comes to you\. Optional ones can stay blank\./)
  assert.doesNotMatch(body, /Every other question|Anything else on the form/)
})
test('Shared links open the page they name and unknown addresses explain themselves', async (t) => {
  const { url } = await site(t)
  const get = async (path, options) => {
    const res = await fetch(url + path, options)
    return [res.status, res.headers.get('content-type').split(';')[0], await res.text()]
  }
  for (const path of ['/', '/?utm_source=mail', '/signup', '/signup/', '/signup?fbclid=1']) {
    const [status, type, body] = await get(path)
    assert.deepEqual([status, type], [200, 'text/html'], path)
    assert.match(body, /Continue with Google/, path)
    assert.doesNotMatch(body, /utm_source|fbclid/, path)
  }
  const [status, type, body] = await get('/about?next=%3Cscript%3E')
  assert.deepEqual([status, type], [404, 'text/html'])
  assert.match(body, /Page not found[\s\S]*href="\/"/)
  assert.doesNotMatch(body, /script%3E|<script/)
  // The desktop app's addresses keep answering in JSON.
  for (const [path, options] of [
    ['/redeem'],
    ['/balance?x=1'],
    ['/healthz?x=1'],
    ['/about', { method: 'POST' }],
  ])
    assert.deepEqual(await get(path, options), [404, 'application/json', '{}'], path)
  // Guessing addresses is limited on its own, so it can't shut visitors out.
  for (let i = 0; i < 300; i++) await get('/wp-admin/' + i)
  assert.equal((await get('/wp-admin'))[0], 429)
  assert.equal((await get('/'))[0], 200)
  const closed = await site(t, { open: false })
  assert.match(await (await fetch(closed.url + '/signup')).text(), /Sign-up is closed/)
  assert.match(await (await fetch(closed.url + '/about')).text(), /Page not found/)
})
const heading = (body) => body.match(/<h1>([^<]+)/)[1]
const post = (url, body, headers = {}) =>
  fetch(url + '/signup', {
    method: 'POST',
    redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body,
  })
// Passes the human check and returns a way to come back from Google.
async function begin(url) {
  const res = await post(url, 'cf-turnstile-response=token')
  assert.equal(res.status, 303)
  const state = new URL(res.headers.get('location')).searchParams.get('state')
  const cookie = res.headers.get('set-cookie').split(';')[0]
  return async (query = 'code=demo', headers = { cookie }) => {
    const back = await fetch(`${url}/auth/google?${query}&state=${state}`, { headers })
    return [back.status, await back.text()]
  }
}
test('A stopped sign-in names its real cause', async (t) => {
  const { url, db } = await site(t)
  const check = await post(url, '')
  assert.equal(check.status, 400)
  const unfinished = await check.text()
  assert.equal(heading(unfinished), 'The human check didn’t finish')
  assert.match(unfinished, /JavaScript, and an ad blocker/)
  assert.match(
    await (await post(url, 'cf-turnstile-response=x', { origin: 'null' })).text(),
    /came from https:/,
  )
  const cancel = await begin(url)
  const [status, body] = await cancel('error=access_denied')
  assert.deepEqual([status, heading(body)], [400, 'You cancelled the sign-in'])
  // The session is spent, so the same address can't be used to finish signing in.
  assert.equal((await cancel())[0], 403)
  assert.equal(heading((await cancel('error=access_denied'))[1]), 'You cancelled the sign-in')
  // Nothing from the address is repeated on the page.
  const [, other] = await (await begin(url))('error=%3Cscript%3Eserver_error')
  assert.equal(heading(other), 'That sign-in didn’t finish')
  assert.doesNotMatch(other, /server_error|<script/)
  assert.equal(db.list().accounts.length, 0)
  assert.match(await (await fetch(url + '/signup')).text(), /<noscript>[^]*needs JavaScript[^]*<\/noscript>/)
})
test('Reloading the page with the code neither fails, repeats the code nor makes another', async (t) => {
  const s = await site(t)
  const finish = await begin(s.url)
  const [, first] = await finish()
  const code = first.match(/invite_[a-f0-9]{64}/)[0]
  for (const headers of [undefined, {}]) {
    const [status, body] = await finish('code=demo', headers)
    assert.deepEqual([status, heading(body)], [403, 'You already signed in'])
    assert.doesNotMatch(body, /invite_[a-f0-9]/)
    assert.match(body, /Get a new code/)
  }
  // The reload did not replace the code, and it still ends on time.
  assert.equal(heading((await (await begin(s.url))())[1]), 'Wait a moment')
  s.offset = 9.9 * 60000
  assert.equal(s.db.redeem(code, newDevice().publicKey).pending, false)
  assert.equal(
    heading(await (await fetch(s.url + '/auth/google?code=a&state=b')).text()),
    'This sign-in has ended',
  )
})
test('Someone who can’t get credits is shown how to use the app without them', async (t) => {
  const cases = [
    ['No credits available right now', { signupLimit: 0 }, /tomorrow/],
    ['No credits available right now', { budget: 0 }, /isn’t giving out/],
    ['No credits available right now', {}, /isn’t giving out/, (db) => db.pause(true)],
    [
      'Credits are off for this account',
      {},
      /contact them/,
      (db, person) => {
        db.signup(person)
        db.revoke(db.list().accounts[0].id)
      },
    ],
  ]
  for (const [title, limits, reason, prepare] of cases) {
    const s = await site(t, limits)
    prepare?.(s.db, s.person)
    const [status, body] = await (await begin(s.url))()
    assert.deepEqual([status, heading(body)], [400, title])
    assert.match(body, reason)
    assert.match(body, /still works without credits[^]*href="\/#start"/)
    assert.doesNotMatch(body, /Start again|[Oo]wner|invite_[a-f0-9]/)
  }
})
test('Any other public name moves to the address where sign-in works', async (t) => {
  const { url } = await site(t)
  const visit = (host, path) =>
    new Promise((resolve, reject) =>
      request(url + path, { headers: { host } }, (res) => {
        res.resume()
        resolve([res.statusCode, res.headers.location])
      })
        .on('error', reject)
        .end(),
    )
  assert.deepEqual(await visit('www.sponsor.example', '/?utm_source=a'), [302, origin + '/'])
  assert.deepEqual(await visit('WWW.sponsor.example:443', '/signup/?code=x'), [302, origin + '/signup'])
  assert.deepEqual(await visit('sponsor.example.', '/signup'), [302, origin + '/signup'])
  // A code is never carried to another address.
  assert.deepEqual(await visit('www.sponsor.example', '/auth/google?code=x&state=y'), [403, undefined])
  for (const host of [
    'sponsor.example',
    'sponsor.example:443',
    'localhost:4250',
    '10.0.0.4',
    '[::1]:80',
    'broker',
  ])
    assert.deepEqual(await visit(host, '/signup'), [200, undefined], host)
})
test('The page with the code says to stop a running app before connecting a sponsor', async (t) => {
  const { url } = await site(t)
  const [, body] = await (await begin(url))()
  const help = body.match(/<details>[^]*<\/details>/)[0]
  assert.ok(help.indexOf('stop FieldApply first') < help.indexOf('./fieldapply start'))
  assert.match(
    help,
    /\$env:FIELDAPPLY_BROKER_URL='https:\/\/sponsor\.example'; node bin\/fieldapply\.mjs start/,
  )
})
// The desktop side of the bridge, talking to the real broker above.
function desktop(t, broker, base = 'https://sponsor.test', send) {
  const dir = mkdtempSync(join(tmpdir(), 'fa-desk-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const engine = {
    view: (id) => ({ id }),
    action: async () => ({ id: 'greenhouse:example:33', kind: 'greenhouse' }),
  }
  const forward = (url, options) => fetch(broker.url + new URL(url).pathname, options)
  const client = creditClient(dir, engine, base, send || forward)
  return (op, code, id = 'first') => client({ id, op, code, jobId: 'greenhouse:example:33' })
}
test('Credits name a wrong clock, a replaced connection and an unreachable sponsor apart', async (t) => {
  const s = await site(t)
  let down = false
  const call = desktop(t, s, 'https://sponsor.test', (url, options) => {
    if (down) throw TypeError('fetch failed')
    return fetch(s.url + new URL(url).pathname, options)
  })
  assert.equal((await call('brief')).connected, false)
  await assert.rejects(call('request'), /Connect/)
  await call('redeem', s.db.invite('friend'))
  s.offset = 5 * 60000
  for (const op of ['balance', 'brief']) {
    const { clock, connected, expired } = await call(op)
    assert.deepEqual([clock, connected, expired], [true, true, undefined], op)
  }
  await assert.rejects(call('request'), /clock/)
  s.offset = 0
  assert.equal((await call('balance')).remaining, 20 * dollar)
  down = true
  await assert.rejects(call('balance'), /still connected/)
  await assert.rejects(call('brief'), /may have used up to \$0\.01/)
  down = false
  // The same account connecting in a second profile ends the first connection.
  await call('redeem', s.db.invite('friend', true), 'second')
  for (const op of ['balance', 'brief']) {
    const { expired, connected } = await call(op)
    assert.deepEqual([expired, connected], [true, false], op)
  }
  assert.equal((await call('balance', undefined, 'second')).connected, true)
})
test('Credits accept the link people are given but never a plain http address', async (t) => {
  const s = await site(t)
  for (const base of ['https://sponsor.test/signup?a=1', 'sponsor.test', 'https://sponsor.test/']) {
    const seen = []
    const call = desktop(t, s, base, (url, options) => {
      seen.push(url)
      return fetch(s.url + new URL(url).pathname, options)
    })
    await call('redeem', s.db.invite('friend', seen.length > 0 || base !== 'https://sponsor.test/signup?a=1'))
    assert.deepEqual(seen, ['https://sponsor.test/redeem'], base)
  }
  const never = () => assert.fail('No request may be sent')
  for (const base of [
    'http://sponsor.test',
    'https://me:pass@sponsor.test',
    'ftp://sponsor.test',
    'https://',
    'a b',
  ])
    assert.deepEqual(
      await desktop(t, s, base, never)('balance'),
      { configured: false, badAddress: true },
      base,
    )
})
test('A refused code says why, and a declined request says when to ask again', async (t) => {
  const s = await site(t)
  const call = desktop(t, s)
  const old = s.db.invite('friend')
  await call('redeem', old)
  await assert.rejects(call('redeem', old), /wrong, expired or already used/)
  await assert.rejects(call('redeem', 'invite_' + 'a'.repeat(64)), /wrong, expired or already used/)
  assert.equal((await call('balance')).connected, true)
  assert.equal((await call('balance')).nextRequest, null)
  const { token } = s.db.redeem(s.db.invite('spender'), newDevice().publicKey)
  // Spend down to $5, a cent at a time, within the daily limits.
  for (let i = 0; i < 1500; i++) {
    s.offset += i % 100 ? 61000 : 86400001
    s.db.settle(s.db.reserve(token, randomUUID(), 'job'), hold)
  }
  const asked = s.db.request(token)
  assert.deepEqual([asked.pending, asked.nextRequest], [true, null])
  const time = Date.now() + s.offset
  s.db.decide(1, null)
  const { pending, declined, canRequest, nextRequest } = s.db.balance(token)
  assert.deepEqual([pending, declined, canRequest], [false, true, false])
  assert.ok(Math.abs(nextRequest - time - 86400000) < 5000)
  s.offset += 86400001
  assert.equal(s.db.balance(token).canRequest, true)
})
// The real page with the sponsor's answers written by the test. No sponsor is contacted.
async function screen(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fa-screen-'))
  const app = await start({ dir, offline: true, port: 0 })
  const page = await (await browser()).newPage()
  page.setDefaultTimeout(5000)
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const sponsor = { calls: [], answer: null }
  await page.route(app.url + '/credits', async (route) => {
    const { op } = route.request().postDataJSON()
    sponsor.calls.push(op)
    const body = await sponsor.answer(op)
    return route.fulfill({ status: body.error ? 400 : 200, json: body })
  })
  await page.goto(app.url)
  return { page, sponsor, dialog: page.locator('#dialog') }
}
const connected = {
  configured: true,
  connected: true,
  host: 'sponsor.test',
  remaining: 20000,
  granted: 20000000,
}
test('Credits open at once and always offer something that can help', async (t) => {
  const { page, sponsor, dialog } = await screen(t)
  const open = async (answer) => {
    sponsor.answer = async () => answer
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Credits' }).click()
    await dialog.getByText('Checking your balance').waitFor({ state: 'detached' })
    return dialog.innerText()
  }
  const code = dialog.locator('[name=invite]')
  assert.match(await open({ error: 'Can’t reach sponsor.test right now.' }), /Can’t reach/)
  assert.equal(await code.count(), 0)
  sponsor.answer = async () => connected
  await dialog.getByRole('button', { name: 'Try again' }).click()
  await dialog.getByText('left of $20.00').waitFor()
  assert.match(
    await open({ configured: false, badAddress: true }),
    /FIELDAPPLY_BROKER_URL needs to look like https:/,
  )
  assert.equal(await code.count(), 0)
  assert.match(await open({ ...connected, clock: true }), /clock looks wrong[^]*Try again/)
  assert.equal(await code.isVisible(), false)
  assert.match(await open({ ...connected, connected: false, expired: true }), /another computer or profile/)
  assert.match(
    await open({ ...connected, connected: false }),
    /If your sponsor sent you one[^]*signing in lasts ten minutes[^]*one profile on one computer/,
  )
  const soon = Date.now() + 3600000
  assert.match(
    await open({ ...connected, declined: true, nextRequest: soon }),
    /declined your last request\. You can ask again (today|tomorrow) after \d/,
  )
  assert.match(await open({ ...connected, canRequest: false }), /You can ask for more tomorrow\./)
  assert.match(
    await open({ ...connected, declined: true, canRequest: true }),
    /declined[^]*Ask for more credit/,
  )
  // An answer that arrives after the person left must not reopen the dialog.
  let release
  sponsor.answer = () => new Promise((resolve) => (release = () => resolve(connected)))
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Credits' }).click()
  await dialog.getByText('Checking your balance').waitFor()
  await page.keyboard.press('Escape')
  const answered = page.waitForResponse('**/credits')
  release()
  await answered
  await page.waitForTimeout(100)
  assert.equal(await dialog.evaluate((d) => d.open), false)
})
test('A finished checklist is kept for its own job and profile, and a failed one can be retried', async (t) => {
  const { page, sponsor, dialog } = await screen(t)
  t.after(closeBrowser)
  // Stands in for the job panel, which other code redraws whenever the job changes.
  const panel = (id) =>
    page.evaluate(async (id) => {
      const { app } = await import('/store.js')
      const { dialog } = await import('/shell.js')
      const { savedChecklist } = await import('/credits.js')
      app.job = { id }
      dialog(
        'Job details',
        `<details open><summary>AI checklist</summary><div id="brief">${savedChecklist(id) || '<button data-act="brief">Make</button>'}</div></details>`,
      )
    }, id)
  const pane = dialog.locator('#brief')
  await panel('one')
  sponsor.answer = async () => ({ error: 'The checklist couldn’t be made.' })
  await pane.getByRole('button').click()
  await pane.getByRole('button', { name: 'Open Credits' }).waitFor()
  let release
  sponsor.answer = () => new Promise((resolve) => (release = resolve))
  await pane.getByRole('button', { name: 'Try again' }).click()
  await pane.getByText('Making a checklist').waitFor()
  // Moving on while it is being made shows nothing on the other job and loses nothing.
  await panel('two')
  assert.equal(await pane.innerText(), 'Make')
  const answered = page.waitForResponse('**/credits')
  release({ ...connected, charge: 1350, text: 'Required <b>ZEBRA-7</b>' })
  await answered
  await page.waitForTimeout(100)
  assert.equal(await pane.innerText(), 'Make')
  await panel('one')
  assert.match(await pane.innerText(), /Required <b>ZEBRA-7<\/b>\s+\$0\.001350 used/)
  assert.deepEqual(sponsor.calls, ['brief', 'brief'])
  await page.evaluate(async () => ((await import('/store.js')).app.id = 'another'))
  await panel('one')
  assert.equal(await pane.innerText(), 'Make')
  await panel('two')
  sponsor.answer = async () => ({ ...connected, connected: false })
  await pane.getByRole('button').click()
  await pane.getByText('Connect credits first.').waitFor()
  assert.deepEqual(await pane.getByRole('button').allInnerTexts(), ['Open Credits'])
})
