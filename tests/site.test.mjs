import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { service } from '../broker/server.mjs'
import { signupSettings } from '../broker/signup.mjs'
import { ledger } from '../broker/ledger.mjs'
import { newDevice } from '../lib/device.mjs'
import { browser, closeBrowser } from '../lib/browser.mjs'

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
