import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { service } from '../broker/server.mjs'
import { signupSettings } from '../broker/signup.mjs'
import { ledger } from '../broker/ledger.mjs'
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
