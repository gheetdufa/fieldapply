import { creditClient } from './lib/credits.mjs'
import { invoke } from './lib/agent.mjs'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createEngine } from './lib/engine.mjs'
import { closeBrowser } from './lib/browser.mjs'
import { presets, states } from './lib/domain.mjs'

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
  const resources = {
    '/': ['index.html', 'text/html'],
    '/mark.svg': ['mark.svg', 'image/svg+xml'],
    '/stamp.svg': ['stamp.svg', 'image/svg+xml'],
    '/prompt.js': ['prompt.js', 'text/javascript'],
    '/app.js': ['app.js', 'text/javascript'],
    '/style.css': ['style.css', 'text/css'],
  }
  const server = createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; img-src 'self' data:",
      })
      res.end(type === 'application/json' ? JSON.stringify(body ?? {}) : body)
    }
    const origin = 'http://127.0.0.1:' + server.address().port
    if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin))
      return send(403, {})
    const url = new URL(req.url, origin)
    try {
      if (req.method === 'GET' && Object.hasOwn(resources, url.pathname)) {
        const [path, type] = resources[url.pathname]
        return send(
          200,
          readFileSync(new URL('./public/' + path, import.meta.url), 'utf8').replace('__TOKEN__', token),
          type,
        )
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
      send(400, { error: error.message.slice(0, 350) })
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
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await start()
  console.log(
    'FieldApply is open at ' +
      app.url +
      '\nLeave this window open while using the app. Press Control-C to stop.',
  )
  if (process.argv.includes('--open')) execFile('open', [app.url])
  for (const sig of ['SIGINT', 'SIGTERM'])
    process.on(sig, async () => {
      await app.close()
      process.exit(0)
    })
}
