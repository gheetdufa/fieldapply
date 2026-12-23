import { randomBytes, createHash } from 'node:crypto'
import { CreditError } from './ledger.mjs'
import { document, joinForm, landing } from './pages.mjs'

export function signupSettings(env) {
  if (env.FIELDAPPLY_PUBLIC_SIGNUP !== 'yes') return null
  const origin = env.FIELDAPPLY_PUBLIC_ORIGIN
  const client = env.GOOGLE_CLIENT_ID,
    secret = env.GOOGLE_CLIENT_SECRET
  const site = env.TURNSTILE_SITE_KEY,
    turnstile = env.TURNSTILE_SECRET_KEY
  if (
    !/^https:\/\/[a-z0-9.-]+$/.test(origin) ||
    new URL(origin).origin !== origin ||
    !/^[\w-]+\.apps\.googleusercontent\.com$/.test(client) ||
    !secret ||
    !/^[\w-]{6,100}$/.test(site) ||
    !turnstile
  )
    throw Error('Public sign-up requires an HTTPS origin, Google web credentials and Turnstile keys.')
  // Cloudflare testing keys MUST NOT run against a funded broker.
  if (/^[123]x0{8}/.test(site) || /^[123]x0{8}/.test(turnstile)) throw Error('Use live Turnstile keys.')
  // Optional. Without it the home page tells visitors to ask whoever invited them.
  const download = env.FIELDAPPLY_DOWNLOAD_URL || ''
  if (download && !/^https:\/\/[a-z0-9.-]+\/[\w./-]*$/i.test(download))
    throw Error('Set FIELDAPPLY_DOWNLOAD_URL to a plain HTTPS link to the desktop ZIP.')
  return { origin, client, secret, site, turnstile, download }
}
// Shared links often gain a tracking query or a trailing slash. Neither changes the page.
export const pagePath = (url) => url.split('?')[0].replace(/(.)\/$/, '$1')
// Only names a visitor could have typed. Loopback, addresses and container names are how a
// proxy or a health check reaches this service, so redirecting those could loop.
const publicName = (host) => /\.[a-z][a-z0-9-]*\.?$/.test(host)
const again = '<p><a class="button" href="/signup">Start again</a></p>'
const without =
  '<p>FieldApply still works without credits. Searching, checking forms and applying are free.</p><p><a class="button" href="/#start">See how to start</a></p>'
// What a visitor sees when the ledger says no. The ledger's own words are for the app and the owner.
const refusals = {
  today: [
    'No credits available right now',
    'Today’s new sign-ups are all taken. Try again tomorrow.',
    without,
  ],
  none: [
    'No credits available right now',
    'The sponsor isn’t giving out new credits at the moment.',
    without,
  ],
  off: [
    'Credits are off for this account',
    'The sponsor turned this account off. If that looks wrong, contact them.',
    without,
  ],
  wait: ['Wait a moment', 'You signed in less than 30 seconds ago. Wait a little, then start again.', again],
}
const random = () => randomBytes(32).toString('base64url')
function html(res, status, title, body, widget = false) {
  const cf = widget ? 'https://challenges.cloudflare.com' : "'none'"
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    // A native form POST sends Origin: null under no-referrer, failing the exact-origin check.
    'Referrer-Policy': widget ? 'same-origin' : 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; script-src " +
      cf +
      '; frame-src ' +
      cf +
      "; connect-src 'self' " +
      (widget ? cf : ''),
  })
  res.end(title ? document(title, body, { widget }) : body)
}
export function signupHandler(db, config, send = fetch) {
  const pending = new Map(),
    finished = new Map()
  let reset = 0,
    count = 0,
    strays = 0,
    attempts = 0
  const fail = (res, status, text, title = 'That sign-in didn’t finish', next = again) =>
    html(res, status, title, `<p>${text}</p>${next}`)
  const missing = (res) =>
    fail(
      res,
      404,
      'There is nothing at this address. Check it for typing mistakes, or start from the home page.',
      'Page not found',
      '<p><a class="button" href="/">Go to the home page</a></p>',
    )
  const busy = (res) =>
    fail(
      res,
      429,
      'A lot of people are here at once. Try again in a minute.',
      'The site is busy',
      '<p><a class="button" href="/">Try again</a></p>',
    )
  async function provider(url, payload, token) {
    const response = await send(url, {
      method: payload ? 'POST' : 'GET',
      ...(payload
        ? { body: new URLSearchParams(payload) }
        : { headers: { Authorization: 'Bearer ' + token } }),
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    if (!response.ok) throw Error('Provider refused request.')
    return response.json()
  }
  return async (req, res) => {
    const path = pagePath(req.url)
    if (Date.now() >= reset) {
      count = strays = attempts = 0
      reset = Date.now() + 60000
    }
    if (!['/', '/signup', '/auth/google'].includes(path)) {
      // Counted apart, so a scanner guessing addresses can't close the real pages.
      return ++strays > 300 ? busy(res) : missing(res)
    }
    if (!config)
      return html(
        res,
        404,
        'Sign-up is closed',
        '<p>The sponsor isn’t taking new sign-ups right now. If they sent you a code, paste it into <strong>Credits</strong> in FieldApply. You don’t need this page.</p><p>Everything except AI checklists works without credits.</p>',
      )
    const { origin, site, turnstile, client, secret } = config
    const callback = origin + '/auth/google'
    if (++count > 300) return busy(res)
    try {
      if (req.method === 'GET' && path !== '/auth/google') {
        // The form only works on the configured origin, so any other name moves there. The
        // destination comes only from trusted configuration, and the query is dropped.
        const host = req.headers.host?.toLowerCase().replace(/:443$/, '') || ''
        if (host !== new URL(origin).hostname && publicName(host)) {
          res.writeHead(302, {
            // Old Railway bookmarks were all for the sign-in page.
            Location: origin + (host.endsWith('.up.railway.app') ? '/signup' : path),
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
          })
          return res.end()
        }
        if (path === '/')
          return html(
            res,
            200,
            '',
            landing(
              `<div class="card"><h2>Get $20 in credits</h2><p>Credits pay for one optional extra, an AI checklist of what a job asks for. Everything else is free without an account.</p>${joinForm(site)}<small>One allowance per person while the sponsor has room.</small></div>`,
              config.download,
            ),
            true,
          )
        return html(
          res,
          200,
          'Get $20 in job credits',
          `<p>Credits pay for AI checklists of what a job asks for. Sign in once to connect your computer. If you have been here before, you keep your balance.</p>
       <div class="card">${joinForm(site)}<small>One $20 allowance per person while the sponsor has room. Credits have no cash value.</small></div>
       <h3>What we keep</h3><p>An account ID that isn’t your name or email, your computer’s public key, which listings you made checklists for and what they cost. We don’t save your email or Google access.</p>
       <p>Cloudflare checks that you’re not a bot. Searching and applying on your computer never need this sign-in.</p>`,
          true,
        )
      }
      if (req.method === 'POST' && req.url === '/signup') {
        if (++attempts > 30 || pending.size >= 300) return busy(res)
        if (
          req.headers.origin !== origin ||
          req.headers['content-type'] !== 'application/x-www-form-urlencoded'
        )
          return fail(
            res,
            403,
            `Your browser didn’t say the form came from ${origin}, so it was refused. Open that address and sign in there. A privacy extension can also cause this.`,
          )
        let body = ''
        for await (const chunk of req) {
          body += chunk.toString()
          if (body.length > 4096) return fail(res, 413, 'The form sent more than it should. Try again.')
        }
        const response = new URLSearchParams(body).get('cf-turnstile-response')
        if (!response || response.length > 2048)
          return fail(
            res,
            400,
            'Wait for the check above the button to finish, then continue. It needs JavaScript, and an ad blocker can hide it.',
            'The human check didn’t finish',
          )
        const check = await provider('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          secret: turnstile,
          response,
        })
        if (
          check.success !== true ||
          check.hostname !== new URL(origin).hostname ||
          check.action !== 'fieldapply_signup'
        )
          return fail(
            res,
            403,
            'Cloudflare couldn’t confirm the check. It may have expired. Start again and wait for it to finish.',
            'The human check didn’t pass',
          )
        const state = random(),
          cookie = random(),
          verifier = random()
        const params = new URLSearchParams({
          response_type: 'code',
          client_id: client,
          redirect_uri: callback,
          scope: 'openid email',
          state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        })
        pending.set(state, { cookie, verifier, expires: Date.now() + 5 * 60000 })
        res.writeHead(303, {
          Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + params,
          'Set-Cookie':
            '__Host-fieldapply=' + cookie + '; Path=/; Max-Age=300; Secure; HttpOnly; SameSite=Lax',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        })
        return res.end()
      }
      if (req.method === 'GET' && path === '/auth/google') {
        const params = new URL(req.url, origin).searchParams
        const state = params.get('state'),
          code = params.get('code')
        const session = pending.get(state)
        const valid =
          session?.expires >= Date.now() &&
          req.headers.cookie?.split(/;\s*/).includes('__Host-fieldapply=' + session.cookie)
        if (valid) {
          pending.delete(state)
          res.setHeader('Set-Cookie', '__Host-fieldapply=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0')
        }
        if (params.get('error') === 'access_denied')
          return fail(
            res,
            valid ? 400 : 403,
            'You stopped at Google. Nothing was changed or charged.',
            'You cancelled the sign-in',
          )
        // A reload or the Back button lands here. The code itself is never kept or shown twice.
        if (!valid && finished.has(state))
          return fail(
            res,
            403,
            'Your code was shown once and can’t be shown again. If you already pasted it, you’re done. If not, wait 30 seconds and get a new one.',
            'You already signed in',
            '<p><a class="button" href="/signup">Get a new code</a></p>',
          )
        if (!valid)
          return fail(
            res,
            403,
            'A sign-in works once, for five minutes, in the browser that started it. If you still need a code, start again. Nothing was charged.',
            'This sign-in has ended',
          )
        if (!code || code.length > 2048)
          return fail(res, 400, 'Google didn’t complete the sign-in. Nothing was charged.')
        const grant = await provider('https://oauth2.googleapis.com/token', {
          client_id: client,
          client_secret: secret,
          code,
          code_verifier: session.verifier,
          redirect_uri: callback,
          grant_type: 'authorization_code',
        })
        if (typeof grant.access_token !== 'string' || !grant.access_token)
          return fail(res, 400, 'Google didn’t complete the sign-in. Nothing was charged.')
        const identity = await provider(
          'https://openidconnect.googleapis.com/v1/userinfo',
          null,
          grant.access_token,
        )
        const result = db.signup(identity)
        finished.set(state, { expires: Date.now() + 10 * 60000 })
        return html(
          res,
          200,
          result.returning ? 'Welcome back' : 'Your allowance is ready',
          `<ol class="todo"><li><h2>Copy this code</h2><p>It works once and lasts ten minutes. Keep it out of agent chats.</p><code>${result.code}</code></li>
       <li><h2>Paste it into FieldApply</h2><p>Open <a href="http://127.0.0.1:4248/" target="_blank" rel="noreferrer">FieldApply on this computer</a>, choose <strong>Credits</strong> and paste the code. This replaces any computer or profile you connected before.</p></li></ol>
       <details><summary>FieldApply isn’t open, or Credits says no sponsor is connected</summary>
       <p>If it isn’t open, start it as usual and choose <strong>Credits</strong>.</p>
       <p>If no sponsor is connected, stop FieldApply first. Close the window it runs in, or press Control-C there. Then start it from its folder with this, and paste the code.</p>
       <h3>Mac or Linux</h3><code>FIELDAPPLY_BROKER_URL=${origin} ./fieldapply start</code>
       <h3>Windows PowerShell</h3><code>$env:FIELDAPPLY_BROKER_URL='${origin}'; node bin/fieldapply.mjs start</code></details>`,
        )
      }
      return missing(res)
    } catch (error) {
      const [title, text, next] = refusals[error.kind] || []
      if (title) return fail(res, 400, text, title, next)
      return fail(
        res,
        400,
        (error instanceof CreditError
          ? error.message
          : 'Google or Cloudflare didn’t answer properly. Try again in a few minutes.') +
          ' Nothing was charged.',
      )
    } finally {
      for (const map of [pending, finished])
        for (const [id, s] of map) if (s.expires < Date.now()) map.delete(id)
    }
  }
}
