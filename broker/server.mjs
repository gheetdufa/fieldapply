import { signupSettings, signupHandler, pagePath } from './signup.mjs'
import { prepareDirectory, settings } from './hosting.mjs'
import { createServer } from 'node:http'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { ledger, CreditError } from './ledger.mjs'
import { brief } from './brief.mjs'

// Requests from the desktop app, with the exact fields each accepts. These always answer in JSON.
const routes = {
  '/redeem': ['code', 'publicKey'],
  '/balance': [],
  '/request': [],
  '/brief': ['job', 'nonce'],
}
export function openLedger() {
  const { dir } = settings(process.env)
  prepareDirectory(dir)
  return ledger({
    dir: dir || process.env.FIELDAPPLY_LEDGER_DIR || fileURLToPath(new URL('./data', import.meta.url)),
    budget: process.env.FIELDAPPLY_BUDGET_USD,
    daily: process.env.FIELDAPPLY_DAILY_USD,
    signupLimit: process.env.FIELDAPPLY_SIGNUPS_PER_DAY,
  })
}
export function service(db, options = {}) {
  // Also enforce edge limits at the TLS proxy. Never trust forwarded headers from clients.
  let reset = 0,
    requests = 0,
    redemptions = 0
  const signup = signupHandler(db, options.signup, options.identityProvider)
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 8000, maxHeaderSize: 4096 },
    async (req, res) => {
      const reply = (status, body) => {
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        res.end(JSON.stringify(body))
      }
      if (req.method === 'GET' && req.url === '/healthz') return reply(200, { ok: true })
      const path = pagePath(req.url)
      const api = path === '/healthz' || Object.hasOwn(routes, path)
      if (req.url === '/signup' || (req.method === 'GET' && !api)) return signup(req, res)
      if (
        req.method !== 'POST' ||
        !Object.hasOwn(routes, req.url) ||
        req.headers.origin ||
        req.headers['content-type'] !== 'application/json'
      )
        return reply(404, {})
      if (Date.now() > reset) {
        reset = Date.now() + 60000
        requests = redemptions = 0
      }
      if (++requests > 500 || (req.url === '/redeem' && ++redemptions > 30))
        return reply(429, { error: 'Please try again later.' })
      try {
        let body = '',
          size = 0
        for await (const chunk of req) {
          if ((size += chunk.length) > 1024) return reply(413, {})
          body += chunk.toString()
        }
        const data = JSON.parse(body)
        if (
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data) ||
          Object.keys(data).sort().join() !== routes[req.url].join() ||
          Object.keys(data).length !== routes[req.url].length ||
          !routes[req.url].every((k) => typeof data[k] === 'string')
        )
          return reply(400, {})
        if (req.url === '/redeem') return reply(200, db.redeem(data.code, data.publicKey))
        const token = req.headers.authorization?.match(/^Bearer (fa_[a-f0-9]{64})$/)?.[1]
        db.authenticate(token, req.url, body, req.headers)
        if (req.url === '/brief') return reply(200, await brief(db, token, data, options))
        return reply(200, req.url === '/balance' ? db.balance(token) : db.request(token))
      } catch (error) {
        reply(400, { error: error instanceof CreditError ? error.message : 'Request failed.' })
      }
    },
  )
  server.maxConnections = 64
  server.setTimeout(55000, (socket) => socket.destroy())
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077)
  const { host, port } = settings(process.env)
  const db = openLedger()
  const { cap, dailyCap } = db.list()
  const live =
    process.env.FIELDAPPLY_LIVE_BILLING === 'yes' &&
    Boolean(process.env.OPENAI_API_KEY) &&
    cap > 0 &&
    dailyCap > 0
  if (process.env.FIELDAPPLY_LIVE_BILLING === 'yes' && !live)
    throw Error('Missing provider key or positive grant and daily limits. Billing disabled.')
  service(db, { key: process.env.OPENAI_API_KEY, live, signup: signupSettings(process.env) }).listen(
    port,
    host,
    () =>
      console.log('Owner service listening. Billing ' + (live && !db.list().paused ? 'enabled.' : 'paused.')),
  )
}
