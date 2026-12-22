import { randomBytes, createHash } from 'node:crypto'
import { CreditError } from './ledger.mjs'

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
  return { origin, client, secret, site, turnstile }
}
const random = () => randomBytes(32).toString('base64url')
const css = `body{background:#faf9f4;color:#1c211e;margin:0;font:16px/1.55 system-ui,sans-serif}main{margin:8vh auto;max-width:520px;padding:0 6%}header{border-bottom:1px solid #b3b5ac;padding-bottom:1rem;font:bold 28px Georgia;color:#2044c8;letter-spacing:-1px}h1{font:normal 40px/1.08 Georgia;letter-spacing:-1.4px}a{color:#2044c8}button{background:#2044c8;color:white;border:0;border-radius:5px;padding:14px 22px;font:600 16px system-ui;margin:16px 0;cursor:pointer}code{display:block;background:#ebece6;padding:18px;overflow-wrap:anywhere;font-size:16px;user-select:all}small{display:block;color:#535b55}`
function html(res, status, title, body, widget = false) {
  const cf = widget ? 'https://challenges.cloudflare.com' : "'none'"
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    // A native form POST sends Origin: null under no-referrer, failing the exact-origin check.
    'Referrer-Policy': widget ? 'same-origin' : 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; script-src " +
      cf +
      '; frame-src ' +
      cf +
      "; connect-src 'self' " +
      (widget ? cf : ''),
  })
  res.end(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FieldApply · ${title}</title><style>${css}</style>${widget ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}<main><header>Field<i>Apply</i></header><h1>${title}</h1>${body}</main></html>`,
  )
}
export function signupHandler(db, config, send = fetch) {
  const pending = new Map()
  let reset = 0,
    count = 0,
    attempts = 0
  const fail = (res, status = 400, msg = 'Sign-in could not be verified. Please start again.') =>
    html(res, status, 'Sign-in paused', `<p>${msg}</p><a href="/signup">Return to sign-in</a>`)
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
    if (!config)
      return html(res, 404, 'Sign-up unavailable', '<p>The sponsor has not enabled public sign-up.</p>')
    const { origin, site, turnstile, client, secret } = config
    const callback = origin + '/auth/google'
    if (Date.now() >= reset) {
      count = attempts = 0
      reset = Date.now() + 60000
    }
    if (++count > 300) return fail(res, 429, 'Please try again in a minute.')
    try {
      if (req.method === 'GET' && (req.url === '/' || req.url === '/signup')) {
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
        return html(
          res,
          200,
          'Get $20 in job credits',
          `<p>Sign in with a verified Google account to connect a device. New users receive a one-time $20 allowance for job checklists while the sponsor has room. Returning users keep their balance.</p>
       <form action="/signup" method="post"><div class="cf-turnstile" data-sitekey="${site}" data-action="fieldapply_signup" data-size="flexible"></div><button>Continue with Google</button></form>
       <small>Google verifies your account and Cloudflare checks for bots. We store a pseudonymous account ID, device public key, listing IDs and usage. We do not save your Google email or access token. Credits have no cash value. Applying locally is free without sign-in.</small>`,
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
      if (req.method === 'GET' && req.url.startsWith('/auth/google?')) {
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
          `<p>Copy this private code into <strong>Credits → Connect device</strong> in FieldApply. It expires in ten minutes and works once. Connecting replaces your previous device. Keep this code out of agent chats.</p>
       <code>${result.code}</code><p>Starting FieldApply for the first time? From the downloaded project folder run</p><code>FIELDAPPLY_BROKER_URL=${origin} ./fieldapply serve</code><p>Then open <a href="http://127.0.0.1:4248/" target="_blank" rel="noreferrer">FieldApply on this computer</a>.</p>`,
        )
      }
      return fail(res, 404)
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
