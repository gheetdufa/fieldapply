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
  const pending = new Map()
  let reset = 0,
    count = 0,
    strays = 0,
    attempts = 0
  const fail = (
    res,
    status = 400,
    msg = 'Sign-ins time out after five minutes, and only work in the browser tab that started them.',
  ) =>
    html(
      res,
      status,
      status === 429 ? 'Too many tries' : 'That sign-in didn’t finish',
      `<p>${msg}</p><p>Nothing was charged.</p><p><a class="button" href="/signup">Start again</a></p>`,
    )
  const missing = (res) =>
    html(
      res,
      404,
      'Page not found',
      '<p>There is nothing at this address. Check it for typing mistakes, or start from the home page.</p><p><a class="button" href="/">Go to the home page</a></p>',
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
      return ++strays > 300 ? fail(res, 429, 'Please try again in a minute.') : missing(res)
    }
    if (!config)
      return html(
        res,
        404,
        'Sign-up is closed',
        '<p>The sponsor isn’t taking new sign-ups right now. FieldApply still works on your computer without one.</p>',
      )
    const { origin, site, turnstile, client, secret } = config
    const callback = origin + '/auth/google'
    if (++count > 300) return fail(res, 429, 'Please try again in a minute.')
    try {
      if (req.method === 'GET' && path !== '/auth/google') {
        // Old Railway bookmarks must load the form on the origin that can submit it.
        // The redirect destination comes only from trusted configuration.
        const host = req.headers.host?.toLowerCase().replace(/:443$/, '')
        if (host?.endsWith('.up.railway.app') && host !== new URL(origin).hostname) {
          res.writeHead(302, {
            Location: origin + '/signup',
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
        if (++attempts > 30 || pending.size >= 300)
          return fail(res, 429, 'Too many attempts. Try again later.')
        if (
          req.headers.origin !== origin ||
          req.headers['content-type'] !== 'application/x-www-form-urlencoded'
        )
          return fail(res, 403)
        let body = ''
        for await (const chunk of req) {
          body += chunk.toString()
          if (body.length > 4096) return fail(res, 413)
        }
        const response = new URLSearchParams(body).get('cf-turnstile-response')
        if (!response || response.length > 2048) return fail(res)
        const check = await provider('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          secret: turnstile,
          response,
        })
        if (
          check.success !== true ||
          check.hostname !== new URL(origin).hostname ||
          check.action !== 'fieldapply_signup'
        )
          return fail(res, 403)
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
        if (
          !session ||
          session.expires < Date.now() ||
          !req.headers.cookie?.split(/;\s*/).includes('__Host-fieldapply=' + session.cookie)
        )
          return fail(res, 403)
        pending.delete(state)
        res.setHeader('Set-Cookie', '__Host-fieldapply=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0')
        if (!code || code.length > 2048) return fail(res)
        const grant = await provider('https://oauth2.googleapis.com/token', {
          client_id: client,
          client_secret: secret,
          code,
          code_verifier: session.verifier,
          redirect_uri: callback,
          grant_type: 'authorization_code',
        })
        if (typeof grant.access_token !== 'string' || !grant.access_token) return fail(res)
        const identity = await provider(
          'https://openidconnect.googleapis.com/v1/userinfo',
          null,
          grant.access_token,
        )
        const result = db.signup(identity)
        return html(
          res,
          200,
          result.returning ? 'Welcome back' : 'Your allowance is ready',
          `<ol class="todo"><li><h2>Copy this code</h2><p>It works once and lasts ten minutes. Keep it out of agent chats.</p><code>${result.code}</code></li>
       <li><h2>Paste it into FieldApply</h2><p>Open <a href="http://127.0.0.1:4248/" target="_blank" rel="noreferrer">FieldApply on this computer</a>, choose <strong>Credits</strong> and paste the code. This replaces any computer you connected before.</p></li></ol>
       <details><summary>FieldApply isn’t open, or Credits says no sponsor is connected</summary><p>Run this in the FieldApply folder, then paste the code.</p><code>FIELDAPPLY_BROKER_URL=${origin} ./fieldapply start</code></details>`,
        )
      }
      return missing(res)
    } catch (error) {
      return fail(
        res,
        400,
        error instanceof CreditError ? error.message : 'Could not verify sign-in. Try again later.',
      )
    } finally {
      for (const [id, s] of pending) if (s.expires < Date.now()) pending.delete(id)
    }
  }
}
