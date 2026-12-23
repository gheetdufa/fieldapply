import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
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
