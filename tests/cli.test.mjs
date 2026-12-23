import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { execFile, spawn } from 'node:child_process'
import { invoke } from '../lib/agent.mjs'
import { start } from '../server.mjs'

const folder = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
// Every run names a port, so a test can never reach an app this person is really using.
const cli = (port, args, { env = {}, file = './fieldapply' } = {}) =>
  new Promise((resolve) =>
    execFile(file, [...args, '--port', String(port)], { env: { ...process.env, ...env } }, (e, out, err) =>
      resolve({ code: e ? e.code : 0, out, err, all: out + err }),
    ),
  )
async function app(t) {
  const app = await start({ port: 0, dir: folder(t), offline: true })
  t.after(() => app.close())
  return { ...app, port: Number(new URL(app.url).port) }
}

test('CLI pause stops auto-apply whatever is typed after it', async (t) => {
  const { engine, port } = await app(t)
  let paused = 0
  const pause = engine.pause
  engine.pause = () => (paused++, pause())
  const id = engine.view().id
  for (const extra of [
    [],
    ['--profile', id],
    ['--profile', 'gone'],
    ['--demo'],
    ['--now'],
    ['now'],
    ['--limit', 'x'],
  ]) {
    const r = await cli(port, ['pause', ...extra])
    assert.equal(r.code, 0, r.all)
    assert.match(r.out, /paused for every profile/)
  }
  assert.equal(paused, 7)
  assert.deepEqual(await invoke(engine, 'pause', { profile: 'gone', reason: 'x' }), { paused: true })
  assert.deepEqual(JSON.parse((await cli(port, ['pause', '--json'])).out), { paused: true })
  assert.equal(paused, 9)
})

test('MCP pause and ping answer while a slow call is still running', { timeout: 20000 }, async (t) => {
  const seen = []
  let finish
  const slow = new Promise((resolve) => (finish = resolve))
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') return res.end('<meta name="fieldapply" content="abc123">')
    let body = ''
    for await (const part of req) body += part
    const { command } = JSON.parse(body)
    seen.push(command)
    if (command === 'search') await slow
    res.end(JSON.stringify({ command }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const child = spawn(process.execPath, ['bin/fieldapply.mjs', 'mcp', '--port', server.address().port])
  t.after(() => (child.kill(), server.close()))
  const replies = []
  const until = async (id) => {
    while (!replies.some((r) => r.id === id)) await new Promise((resolve) => setTimeout(resolve, 10))
  }
  let text = ''
  child.stdout.on('data', (part) => {
    const lines = (text += part).split('\n')
    text = lines.pop()
    replies.push(...lines.map((line) => JSON.parse(line)))
  })
  const say = (id, method, params) =>
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  const tool = (id, name) => say(id, 'tools/call', { name: 'fieldapply_' + name })
  say(1, 'initialize', {})
  tool(2, 'search')
  tool(3, 'status')
  tool(4, 'pause')
  say(5, 'ping')
  await Promise.all([until(4), until(5)])
  assert.ok(seen.includes('pause'))
  assert.ok(!seen.includes('status'), 'other calls keep their order')
  assert.ok(!replies.some((r) => r.id === 2 || r.id === 3))
  finish()
  child.stdin.end()
  await Promise.all([until(2), until(3)])
  assert.ok(replies.findIndex((r) => r.id === 2) < replies.findIndex((r) => r.id === 3))
})
