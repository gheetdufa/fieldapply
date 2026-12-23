import { creditClient } from './lib/credits.mjs'
import { invoke } from './lib/agent.mjs'
import { createServer } from 'node:http'
import { readFileSync, existsSync, realpathSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createEngine } from './lib/engine.mjs'
import { availability, closeBrowser } from './lib/browser.mjs'
import { presets, states } from './lib/domain.mjs'
import { resources } from './lib/assets.mjs'

export async function start({
  dir = fileURLToPath(new URL('./data/', import.meta.url)),
  port = 4248,
  offline = false,
} = {}) {
  const engine = createEngine(dir, { offline })
  const sponsorConfig = new URL('./sponsor.json', import.meta.url)
  const sponsor =
    !offline &&
    (process.env.FIELDAPPLY_BROKER_URL ||
      (existsSync(sponsorConfig) && JSON.parse(readFileSync(sponsorConfig, 'utf8')).origin))
  const credits = creditClient(dir, engine, sponsor)
  const token = randomBytes(24).toString('hex')
  const server = createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': /^(text|application)/.test(type) ? type + '; charset=utf-8' : type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        // Other sites can't load these files, so they can't tell that the app is running.
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy':
          "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; img-src 'self' data:",
      })
      res.end(type === 'application/json' ? JSON.stringify(body ?? {}) : body)
    }
    const origin = 'http://127.0.0.1:' + server.address().port
    // The page has one address. Typing the usual alias for this computer leads there.
    if (
      req.method === 'GET' &&
      req.url === '/' &&
      req.headers.host === 'localhost:' + server.address().port
    ) {
      res.writeHead(302, {
        Location: origin + '/',
        'Cache-Control': 'no-store',
      })
      return res.end()
    }
    if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin))
      return send(403, {})
    try {
      const url = new URL(origin + req.url)
      if (req.method === 'GET' && Object.hasOwn(resources, url.pathname)) {
        const [path, type] = resources[url.pathname]
        const file = readFileSync(new URL('./public/' + path, import.meta.url))
        return send(200, path === 'index.html' ? file.toString().replace('__TOKEN__', token) : file, type)
      }
      if (req.headers['x-fieldapply'] !== token) return send(403, { error: 'Reload this window.' })
      if (req.method === 'GET' && url.pathname === '/revision')
        return send(200, { revision: engine.revision() })
      if (req.method === 'GET' && url.pathname === '/state')
        return send(200, {
          ...engine.view(url.searchParams.get('id')),
          presets,
          states,
          sponsored: !!sponsor,
          sponsor: sponsor || '',
          formChecks: Object.values(availability()).every(Boolean),
          folder: fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, ''),
          windows: process.platform === 'win32',
        })
      if (
        req.method === 'POST' &&
        ['/agent', '/action', '/credits'].includes(url.pathname) &&
        req.headers.origin === origin &&
        req.headers['content-type'] === 'application/json'
      ) {
        let buf = ''
        req.setEncoding('utf8')
        for await (const part of req) {
          buf += part
          if (buf.length > 8000000) throw Error('Use a PDF under 5 MB.')
        }
        const body = JSON.parse(buf)
        if (url.pathname === '/credits') return send(200, await credits(body))
        if (url.pathname === '/agent')
          return send(200, await invoke(engine, body.command, body.args, offline))
        return send(200, await engine.action(body))
      }
      send(404, {})
    } catch (error) {
      send(400, {
        error: error.message.slice(0, 350),
        field: error.field,
        code: error.code,
      })
    }
  })
  await new Promise((resolve, reject) => server.on('error', reject).listen(port, '127.0.0.1', resolve))
  const timer = setInterval(
    () =>
      engine.tick().catch((e) => {
        engine.pause()
        console.error('Automation paused:', e.message)
      }),
    5 * 60 * 1000,
  )
  const url = 'http://127.0.0.1:' + server.address().port
  return {
    url,
    engine,
    async close() {
      clearInterval(timer)
      engine.pause()
      server.close()
      await closeBrowser()
    },
  }
}
const main = process.argv[1]
if (main && existsSync(main) && import.meta.url === pathToFileURL(realpathSync(main)).href) {
  const app = await start()
  console.log(
    'FieldApply is open at ' +
      app.url +
      '\nLeave this window open while using the app. Press Control-C to stop.',
  )
  if (process.argv.includes('--open')) execFile('open', [app.url])
  // Closing the terminal window sends SIGHUP. Without this, sending could go on with no window.
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(sig, async () => {
      await app.close()
      process.exit(0)
    })
}
