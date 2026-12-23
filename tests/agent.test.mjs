import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { start } from '../server.mjs'
import { agentLaunch, call, checkup, endpoint, format } from '../bin/fieldapply.mjs'
import { tools, validate } from '../lib/agent.mjs'

test('CLI and MCP share the queue but cannot enable or approve applications', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-bridge-'))
  const app = await start({ port: 0, dir, offline: true })
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const port = new URL(app.url).port
  const run = async (...args) =>
    JSON.parse((await promisify(execFile)('./fieldapply', [...args, '--port', port, '--json'])).stdout)
  const sim = await run('practice')
  assert.equal(sim.counts.submitted, 1)
  const detail = await run('show', 'sample:license', '--demo')
  assert.match(detail.prompts[0].label, /independent clinical license/)
  assert.doesNotMatch(JSON.stringify(detail), /Sample\.pdf|sam@example|approval|signature|token/)
  await run('shortlist', 'sample:license', '--demo')
  assert.equal((await run('jobs', '--saved', '--demo')).total, 1)
  assert.equal((await run('status')).live, false)
  assert.throws(() => validate('arm', {}))
  assert.throws(() => validate('show', { job: 'x', op: 'approve' }))
  assert.throws(() => endpoint('4248@example.com'))
  await assert.rejects(call(port, 'search', {}), /disabled/)
  const messages = [
    ['initialize', { protocolVersion: '2025-11-25' }],
    ['tools/list'],
    ['tools/call', { name: 'fieldapply_jobs', arguments: { profile: 'demo', saved: true } }],
    ['tools/call', { name: 'fieldapply_approve' }],
  ]
  for (const name of ['codex', 'claude']) {
    const [bin, opts] = agentLaunch(name, port)
    const args =
      name === 'codex'
        ? JSON.parse(opts[3].split('args=')[1])
        : JSON.parse(opts[1]).mcpServers.fieldapply.args
    const proc = spawn(process.execPath, args)
    let body = ''
    proc.stdout.on('data', (x) => (body += x))
    const exited = new Promise((r) => proc.on('close', r))
    proc.stdin.end(
      messages
        .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', method, params, id }))
        .join('\n') + '\n',
    )
    assert.equal(await exited, 0)
    const replies = body
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
      .sort((a, b) => a.id - b.id)
    assert.equal(replies[1].result.tools.length, tools.length)
    assert.equal(JSON.parse(replies[2].result.content[0].text).items[0].id, 'sample:license')
    assert.equal(replies[3].error.code, -32602)
    assert.equal(bin, name)
  }
})
test('Interface doctor names the exact fix for each missing piece', () => {
  const ready = {
    node: 'v24.1.0',
    playwright: true,
    chromium: true,
    claude: true,
    codex: false,
    install: [],
    folder: process.cwd(),
    server: 'http://x',
  }
  assert.doesNotMatch(checkup(ready, true), /install|–/)
  const old = checkup({ ...ready, node: 'v20.11.1' }, false)
  assert.match(old, /– Node 20\.11\.1 is too old.*22 or later\n.*nodejs\.org/)
  assert.doesNotMatch(old, /✓|fieldapply start/)
  const install = ['npm install --no-save playwright', './node_modules/.bin/playwright install chromium']
  const bare = checkup({ ...ready, playwright: false, chromium: false, claude: false, install }, false)
  assert.match(
    bare,
    /auto-apply\n {6}npm install --no-save playwright\n {6}\.\/node_modules\S+ install chromium/,
  )
  assert.match(bare, /\.\/fieldapply start/)
  const away = checkup({ ...ready, chromium: false, install: install.slice(1), folder: '/My Jobs' }, true)
  assert.match(away, /auto-apply\n {6}cd "\/My Jobs"\n {6}\.\/node_modules/)
})
test('Interface terminal output is readable and keeps the ids that commands need', async () => {
  const status = { live: false, attempts: 1, daily: 3, missing: ['a PDF résumé'], counts: { questions: 2 } }
  assert.match(format(status), /Auto-apply is off\. 1 of 3/)
  assert.match(format(status), /2 {2}Needs answers/)
  assert.match(format(status), /add a PDF résumé/)
  const items = [{ id: 'greenhouse:a:1', title: 'Nurse', company: 'A', location: 'Remote', status: 'new' }]
  assert.match(format({ total: 9, items }), /greenhouse:a:1[\s\S]*Showing 1 of 9/)
  assert.equal(format({ total: 0, items: [] }), 'Nothing to show yet.')
  assert.equal(format([{ id: 'x', label: 'Mine' }]), 'Mine  ·  x')
})
