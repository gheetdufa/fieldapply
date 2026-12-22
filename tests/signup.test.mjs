import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { service } from '../broker/server.mjs'
import { signupSettings } from '../broker/signup.mjs'
import { ledger, dollar } from '../broker/ledger.mjs'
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
const member = { sub: '101', email_verified: true, email: 'someone@example.invalid' }
function setup(t, signupLimit = 5) {
  const dir = mkdtempSync(join(tmpdir(), 'fa-auth-'))
  let time = Date.now()
  const db = ledger({ dir, budget: 40, signupLimit, now: () => time })
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { db, dir, advance: (ms) => (time += ms) }
}
async function startBroker(t, db, identityProvider, settings = env) {
  const server = service(db, { signup: signupSettings(settings), identityProvider })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}
test('public access must be explicitly configured with a protected origin and real widget keys', () => {
  assert.equal(signupSettings({}), null)
  for (const override of [
    { TURNSTILE_SECRET_KEY: '' },
    { GOOGLE_CLIENT_SECRET: '' },
    { FIELDAPPLY_PUBLIC_ORIGIN: 'http://site.test' },
    { FIELDAPPLY_PUBLIC_ORIGIN: 'https://fake@site.test' },
    { TURNSTILE_SITE_KEY: '1x00000000000000000000AA' },
  ])
    assert.throws(() => signupSettings({ ...env, ...override }))
})
test('signup cannot reset spending, bypass revocation, recycle codes or exceed daily and lifetime grants', (t) => {
  const { db, advance } = setup(t, 1)
  const device = newDevice()
  const redeem = (code) => db.redeem(code, device.publicKey)
  assert.throws(() => db.signup({ ...member, email_verified: false }))
  const first = db.signup(member)
  assert.equal(first.returning, false)
  const { token } = redeem(first.code)
  assert.throws(() => redeem(first.code))
  const receipt = db.reserve(token, randomUUID(), 'job')
  db.settle(receipt, 500)
  assert.throws(() => db.signup(member), /30 seconds/)
  advance(31000)
  const again = db.signup({ ...member, email: 'changed@example.invalid' })
  assert.equal(again.returning, true)
  assert.equal(redeem(again.code).remaining, 20 * dollar - 500)
  assert.throws(() => db.balance(token))
  assert.equal(db.list().allocated, 20 * dollar)
  db.revoke(db.list().accounts[0].id)
  advance(31000)
  assert.throws(() => db.signup(member), /Contact/)
  assert.throws(() => db.signup({ ...member, sub: '102' }), /limit/)
  advance(86400001)
  const later = db.signup({ ...member, sub: '102' })
  advance(610000)
  assert.throws(() => redeem(later.code))
  advance(86400001)
  assert.throws(() => db.signup({ ...member, sub: '103' }), /budget/)
})
test('Railway signup links move to the configured origin without forwarding submissions or codes', async (t) => {
  const { db } = setup(t)
  const alias = 'old-service.up.railway.app'
  const local = await startBroker(t, db)
  const visit = (url, host, path, method = 'GET') =>
    new Promise((resolve, reject) => {
      const headers = { host, 'x-forwarded-host': 'untrusted.example' }
      if (method === 'POST') {
        headers.origin = 'https://' + alias
        headers['content-type'] = 'application/x-www-form-urlencoded'
      }
      request(url + path, { method, headers }, (response) => {
        response.resume()
        resolve(response)
      })
        .on('error', reject)
        .end()
    })
  for (const path of ['/', '/signup']) {
    const redirect = await visit(local, alias, path)
    assert.equal(redirect.statusCode, 302)
    assert.equal(redirect.headers.location, origin + '/signup')
    assert.equal(redirect.headers['referrer-policy'], 'no-referrer')
    assert.equal(redirect.headers['cache-control'], 'no-store')
    assert.equal((await visit(local, 'sponsor.example', path)).statusCode, 200)
  }
  assert.equal((await visit(local, alias, '/signup', 'POST')).statusCode, 403)
  assert.equal((await visit(local, alias, '/auth/google?code=demo&state=demo')).statusCode, 403)
  assert.equal((await visit(local, alias, '/healthz')).statusCode, 200)
  const original = await startBroker(t, db, undefined, {
    ...env,
    FIELDAPPLY_PUBLIC_ORIGIN: 'https://' + alias,
  })
  assert.equal((await visit(original, alias, '/signup')).statusCode, 200)
})
test('both signup forms send the exact browser Origin and reach the Google redirect', async (t) => {
  const { db } = setup(t)
  const checks = []
  const local = await startBroker(t, db, async (url, { body }) => {
    checks.push([url, body.get('response')])
    return Response.json({ success: true, hostname: 'sponsor.example', action: 'fieldapply_signup' })
  })
  const page = await (await browser()).newPage({ serviceWorkers: 'block' })
  t.after(closeBrowser)
  let postedOrigin, redirect
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.href === 'https://challenges.cloudflare.com/turnstile/v0/api.js')
      return route.fulfill({
        contentType: 'application/javascript',
        body: `document.querySelector('form').insertAdjacentHTML('beforeend',
          '<input type="hidden" name="cf-turnstile-response" value="test-token">')`,
      })
    if (url.origin !== origin) return route.abort()
    // Forward the browser's actual headers to the local broker. Never follow Google redirects.
    const response = await route.fetch({ url: local + url.pathname, maxRedirects: 0 })
    if (request.method() === 'POST') {
      postedOrigin = await request.headerValue('origin')
      redirect = response
      return route.fulfill({ status: 200, body: 'Redirect intercepted' })
    }
    return route.fulfill({ response })
  })
  for (const path of ['/', '/signup']) {
    const form = await page.goto(origin + path)
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    assert.equal(postedOrigin, origin, path)
    assert.equal(form.headers()['referrer-policy'], 'same-origin')
    assert.equal(redirect.status(), 303)
    assert.equal(new URL(redirect.headers().location).origin, 'https://accounts.google.com')
    assert.equal(redirect.headers()['referrer-policy'], 'no-referrer')
    assert.deepEqual(checks.splice(0), [
      ['https://challenges.cloudflare.com/turnstile/v0/siteverify', 'test-token'],
    ])
  }
  assert.equal(db.list().allocated, 0)
})
test('invalid signup origins and content types are rejected before Turnstile verification', async (t) => {
  const { db } = setup(t)
  let checks = 0
  const local = await startBroker(t, db, async () => {
    checks++
    return Response.json({ success: false })
  })
  for (const headers of [
    {},
    { origin: 'null' },
    { origin: 'http://sponsor.example' },
    { origin: origin + ':8443' },
    { origin: origin + '.example.net' },
    { origin, 'content-type': 'text/plain' },
  ]) {
    const res = await fetch(local + '/signup', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
      body: 'cf-turnstile-response=test-token',
    })
    assert.equal(res.status, 403)
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  }
  assert.equal(checks, 0)
})
test('OAuth uses verified Turnstile origin and action, session cookie, PKCE, one-time state and server-side Google identity', async (t) => {
  const { db, dir } = setup(t)
  let verified = false,
    challenge
  const provider = async (url, opts) => {
    assert.equal(opts.redirect, 'error')
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      assert.equal(opts.body.get('secret'), env.TURNSTILE_SECRET_KEY)
      const kind = opts.body.get('response')
      return Response.json({
        success: kind !== 'bad',
        hostname: kind === 'foreign' ? 'fake.test' : 'sponsor.example',
        action: kind === 'wrong' ? 'other' : 'fieldapply_signup',
      })
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal(opts.body.get('client_secret'), env.GOOGLE_CLIENT_SECRET)
      assert.equal(opts.body.get('redirect_uri'), origin + '/auth/google')
      assert.equal(createHash('sha256').update(opts.body.get('code_verifier')).digest('base64url'), challenge)
      return Response.json({ access_token: 'fake-google-token' })
    }
    assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo')
    assert.equal(opts.headers.Authorization, 'Bearer fake-google-token')
    return Response.json({ ...member, email_verified: verified })
  }
  const url = await startBroker(t, db, provider)
  const page = await (await fetch(url + '/signup')).text()
  assert.match(page, /Continue with Google/)
  assert.doesNotMatch(page, /fake-google-secret|fake-turnstile-secret/)
  const start = (token, from = origin) =>
    fetch(url + '/signup', {
      method: 'POST',
      redirect: 'manual',
      headers: { origin: from, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ 'cf-turnstile-response': token }),
    })
  for (const value of ['bad', 'foreign', 'wrong']) assert.equal((await start(value)).status, 403)
  assert.equal((await start('pass', 'https://other.test')).status, 403)
  for (const good of [false, true]) {
    const begin = await start('pass')
    assert.equal(begin.status, 303)
    const target = new URL(begin.headers.get('location'))
    assert.equal(target.origin, 'https://accounts.google.com')
    assert.equal(target.searchParams.get('scope'), 'openid email')
    challenge = target.searchParams.get('code_challenge')
    const cookie = begin.headers.get('set-cookie')
    assert.match(cookie, /Secure; HttpOnly; SameSite=Lax/)
    const finish = (c = cookie.split(';')[0]) =>
      fetch(url + '/auth/google?code=demo&state=' + target.searchParams.get('state'), {
        headers: { cookie: c },
      })
    assert.equal((await finish('wrong=1')).status, 403)
    verified = good
    const res = await finish()
    const html = await res.text()
    assert.equal(res.status, good ? 200 : 400)
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
    assert.doesNotMatch(html, /fake-google|fake-turnstile|someone@example|cloudflare.com/)
    if (good) {
      const activation = html.match(/invite_[a-f0-9]{64}/)[0]
      assert.equal(db.redeem(activation, newDevice().publicKey).remaining, 20 * dollar)
    } else assert.equal(db.list().allocated, 0)
    assert.equal((await finish()).status, 403)
  }
  const raw = readFileSync(join(dir, 'credits.sqlite'))
  for (const secret of [
    member.email,
    env.GOOGLE_CLIENT_SECRET,
    env.TURNSTILE_SECRET_KEY,
    'fake-google-token',
  ])
    assert.equal(raw.includes(secret), false)
})
test('Interface home page explains the app, loads nothing extra and fits a phone', async (t) => {
  const { db } = setup(t)
  const local = await startBroker(t, db)
  const response = await fetch(local + '/')
  const body = await response.text()
  const policy = response.headers.get('content-security-policy')
  assert.match(policy, /default-src 'none'/)
  assert.match(policy, /img-src data:; font-src data:/)
  assert.doesNotMatch(policy, /script-src[^;]*unsafe/)
  assert.match(body, /Ask the person who invited you/)
  assert.doesNotMatch(body, /fake-google-secret|fake-turnstile-secret/)
  const remote = [...body.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => new URL(m[1]).origin)
  assert.deepEqual([...new Set(remote)], ['https://challenges.cloudflare.com'])
  const page = await (await browser()).newPage({ viewport: { width: 360, height: 780 } })
  t.after(closeBrowser)
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort())
  for (const path of ['/', '/signup', '/auth/google?code=x&state=y']) {
    await page.goto(local + path)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
    assert.equal(await page.locator('h1').count(), 1, path)
  }
  await page.close()
})
test('Interface download link must be plain HTTPS', () => {
  const url = 'https://files.example/FieldApply.zip'
  assert.equal(signupSettings({ ...env, FIELDAPPLY_DOWNLOAD_URL: url }).download, url)
  assert.equal(signupSettings(env).download, '')
  for (const bad of ['http://files.example/a.zip', 'javascript:alert(1)', url + '"onclick="x'])
    assert.throws(() => signupSettings({ ...env, FIELDAPPLY_DOWNLOAD_URL: bad }), /DOWNLOAD/)
})
