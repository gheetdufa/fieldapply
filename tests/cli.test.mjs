import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { createServer as createSocket } from 'node:net'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { invoke, tools } from '../lib/agent.mjs'
import { format, statusKey, toArgs } from '../bin/fieldapply.mjs'
import { createEngine } from '../lib/engine.mjs'
import { newProfile } from '../lib/domain.mjs'
import { sampleJob } from '../lib/sample.mjs'
import { start } from '../server.mjs'

const folder = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
// Every run names a port, so a test can never reach an app this person is really using.
const cli = (port, args, { env = {}, file = './fieldapply', before = [] } = {}) =>
  new Promise((resolve) => {
    const all = [...before, ...args, '--port', String(port)]
    const child = execFile(file, all, { env: { ...process.env, ...env }, timeout: 20000 }, (e, out, err) =>
      resolve({ code: e ? e.code : 0, out, err, all: out + err }),
    )
    child.stdin.end()
  })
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

// A real profile with one job from a made-up board, and a form check that returns `outcome`.
async function board(t, outcome) {
  const item = { ...sampleJob('1', 'Designer', 'Acme', 'Boston, MA'), kind: 'greenhouse', slug: 'acme' }
  const engine = createEngine(folder(t), {
    driver: async () => structuredClone(outcome),
    search: async () => ({ jobs: [item], stats: [{ source: 'greenhouse:acme', count: 1 }], offsets: {} }),
    importJob: async () => ({ ...item, id: 'greenhouse:acme:link', imported: true }),
  })
  const { id } = engine.view()
  const profile = { ...newProfile('general'), titles: 'Designer', boards: 'greenhouse:acme' }
  await engine.action({ op: 'save', id, profile })
  await invoke(engine, 'refresh')
  return { engine, id, job: item.id }
}
const ask = [
  { key: 'q', label: 'Can you work\nnights?', type: 'select', options: ['Yes', 'No'], required: true },
]

test('CLI and agents see the state the app shows, with the reason a check stopped', async (t) => {
  const human = 'Verification or sign-in required.'
  const stopped = await board(t, { status: 'manual', note: human })
  for (const command of ['inspect', 'show']) {
    const seen = await invoke(stopped.engine, command, { job: stopped.job })
    assert.equal(seen.status, 'manual')
    assert.equal(seen.note, human)
    assert.match(format(seen), /Apply on their site\. Verification or sign-in required/)
  }

  const plain = await board(t, { status: 'ready', review: { signature: 's', ask: [], fill: [] } })
  await invoke(plain.engine, 'add', { url: 'https://example.com/a' })
  const link = 'greenhouse:acme:link'
  const status = () => plain.engine.view().jobs.find((j) => j.id === link).status
  assert.equal((await invoke(plain.engine, 'inspect', { job: link })).status, status())
  assert.equal(status(), 'qualify')

  const asks = await board(t, { status: 'questions', review: { signature: 's', ask, fill: [] } })
  const before = await invoke(asks.engine, 'inspect', { job: asks.job })
  assert.equal(before.questions, 1)
  assert.match(format(before, 'inspect'), /The form asks\n {2}- Can you work nights\?\n {6}Yes \/ No/)
  assert.doesNotMatch(format(before, 'inspect'), /About the job/)
  assert.match(format(before, 'show'), /About the job/)
  const { token } = await asks.engine.action({ op: 'detail', id: asks.id, jobId: asks.job })
  const values = { q: 'Yes' }
  await asks.engine.action({
    op: 'approve',
    id: asks.id,
    jobId: asks.job,
    token,
    signature: 's',
    confirm: true,
    values,
  })
  const after = await invoke(asks.engine, 'show', { job: asks.job })
  assert.deepEqual([after.status, after.questions, after.prompts], ['ready', 0, []])
  assert.equal((await invoke(asks.engine, 'jobs')).items[0].questions, 0)
  await asks.engine.action({
    op: 'save',
    id: asks.id,
    profile: { ...asks.engine.view().profile, titles: 'Nurse' },
  })
  assert.equal((await invoke(asks.engine, 'show', { job: asks.job })).status, 'blocked')
})

test('CLI names the missing install and leaves jobs alone', async (t) => {
  // A browser folder with nothing in it, set before any Playwright code loads.
  const script = `
    import { start } from './server.mjs'
    const app = await start({ port: 0, dir: process.argv[1], offline: true })
    console.log(new URL(app.url).port)`
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: folder(t) }
  const child = spawn(process.execPath, ['--input-type=module', '-e', script, folder(t)], { env })
  t.after(() => child.kill())
  const port = await new Promise((resolve) => child.stdout.once('data', (s) => resolve(String(s).trim())))
  for (const args of [['practice'], ['inspect', 'sample:license', '--demo']]) {
    const r = await cli(port, args)
    assert.equal(r.code, 1)
    assert.match(
      r.err,
      /Chromium browser isn’t installed\. No job was changed\..*playwright install chromium/,
    )
  }
  const jobs = JSON.parse((await cli(port, ['jobs', '--demo', '--json'])).out).items
  assert.ok(jobs.length && jobs.every((j) => j.status === 'new'))
  const doctor = JSON.parse((await cli(port, ['doctor', '--json'], { env })).out)
  assert.equal(doctor.chromium, false)
  // Each step runs a file that exists, or one the step before it installs.
  const [first] = doctor.install
  assert.ok(first.startsWith('npm install') || existsSync(join(doctor.folder, first.split(' ')[0])))
  assert.match(doctor.install.at(-1), /playwright install chromium$/)
})

test('CLI job statuses use the words of the app and refuse unknown ones', async (t) => {
  for (const text of ['questions', 'Questions', 'needs answers', 'Needs answers'])
    assert.equal(statusKey(text), 'questions')
  const { engine, port } = await app(t)
  const all = await cli(port, ['jobs', '--demo', '--status', 'New match'])
  assert.match(all.out, /· New match\n[\s\S]*Showing 4 of 4/)
  const none = await cli(port, ['jobs', '--demo', '--status', 'needs answers'])
  assert.deepEqual([none.code, none.out], [0, 'No jobs match. Run ./fieldapply jobs to see them all.\n'])
  const wrong = await cli(port, ['jobs', '--status', 'bogus'])
  assert.equal(wrong.code, 1)
  assert.match(wrong.err, /Choose status from .*new.*qualify.*questions/)
  await assert.rejects(invoke(engine, 'jobs', { status: 'bogus' }), /Choose status from/)
  assert.match(format({ total: 4, items: [] }, 'jobs'), /There are 4 in all/)
  assert.match(format({ total: 0, items: [], coverage: [] }, 'search'), /No open jobs match/)
})

test('CLI says when employers did not answer', async (t) => {
  const down = { source: 'greenhouse:acme', error: 'fetch failed' }
  const up = { source: 'lever:birch', count: 1 }
  const none = /^No employer answered: greenhouse:acme \(fetch failed\)\./
  assert.match(format({ total: 0, items: [], coverage: [down] }, 'search'), none)
  assert.match(format({ counts: { new: 3 }, coverage: [down] }, 'refresh'), none)
  assert.match(format({ counts: { new: 3 }, coverage: [down] }, 'refresh'), /from before:\n +3 {2}New match/)
  const some = /1 of 2 employers did not answer: greenhouse:acme/
  assert.match(format({ total: 0, items: [], coverage: [down, up] }, 'search'), some)
  assert.match(format({ counts: { new: 3 }, coverage: [down, up] }, 'refresh'), some)
  assert.doesNotMatch(format({ counts: { new: 3 }, coverage: [up] }, 'refresh'), /answer/)
  const many = format({ counts: {}, coverage: Array(8).fill(down).concat(up) }, 'refresh')
  assert.match(many, /8 of 9 employers.*, 3 more\./)

  // Scripts can tell too, with or without --json.
  const server = createServer((req, res) =>
    res.end(
      req.method === 'GET'
        ? '<meta name="fieldapply" content="abc123">'
        : JSON.stringify({ total: 0, offset: 0, items: [], coverage: [down] }),
    ),
  )
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  for (const extra of [[], ['--json']])
    assert.equal((await cli(server.address().port, ['search', '--query', 'Nurse', ...extra])).code, 1)
})

test('CLI history shows local time and keeps the exact time in JSON', async (t) => {
  const { engine, port } = await app(t)
  await engine.action({ op: 'reset' })
  const { token } = await engine.action({ op: 'detail', id: 'demo', jobId: 'sample:license' })
  await engine.action({ op: 'skip', id: 'demo', jobId: 'sample:license', token })
  const [{ time }] = engine.view('demo').history
  const show = async (TZ, ...more) => (await cli(port, ['history', '--demo', ...more], { env: { TZ } })).out
  const local = (timeZone) => new Date(time).toLocaleString('sv-SE', { timeZone }).slice(0, 16)
  for (const zone of ['America/Los_Angeles', 'Asia/Tokyo'])
    assert.ok((await show(zone)).includes('Skipped · ' + local(zone)))
  assert.equal(JSON.parse(await show('Asia/Tokyo', '--json')).items[0].time, time)
})

test('CLI status names its profile and the one that is sending', async (t) => {
  const { engine, id } = await board(t, { status: 'manual', note: 'x' })
  const sam = (await engine.action({ op: 'create', label: 'Sam nursing' })).id
  const contact = { first: 'Sam', last: 'Lee', email: 'sam@example.invalid', phone: '2025550143' }
  await engine.action({
    op: 'save',
    id: sam,
    label: 'Sam nursing',
    profile: { ...engine.view(id).profile, ...contact, daily: 4 },
    resume: { name: 'cv.pdf', data: Buffer.from('%PDF-1.4').toString('base64') },
  })
  assert.match(format(await invoke(engine, 'status')), /^My search\nAuto-apply is off\. 0 of 3/)
  await engine.action({ op: 'arm', id: sam, confirm: 'APPLY', version: engine.view(sam).version })
  const other = await invoke(engine, 'status')
  assert.deepEqual([other.live, other.activeHere, other.active.label], [true, false, 'Sam nursing'])
  assert.match(format(other), /^Auto-apply is ON for Sam nursing\..*\n\nMy search\n0 of 3/)
  assert.ok(format(other).includes('status --profile ' + sam))
  assert.match(
    format(await invoke(engine, 'status', { profile: sam })),
    /^Sam nursing\nAuto-apply is ON\. 0 of 4/,
  )
  const listed = format(await invoke(engine, 'profiles')).split('\n')
  assert.deepEqual(
    listed.map((line) => /is ON/.test(line)),
    [false, true],
  )
  await invoke(engine, 'pause')
})

test('CLI runs through a linked folder or a linked command', async (t) => {
  const dir = folder(t)
  symlinkSync(process.cwd(), join(dir, 'app folder'))
  mkdirSync(join(dir, 'bin'))
  symlinkSync('../app folder/fieldapply', join(dir, 'bin/fieldapply'))
  symlinkSync(join(dir, 'bin/fieldapply'), join(dir, 'fa'))
  for (const file of ['app folder/fieldapply', 'app folder/bin/fieldapply.mjs', 'bin/fieldapply', 'fa']) {
    const r = await cli(1, ['help'], { file: join(dir, file) })
    assert.match(r.out, /Start here/, file + r.err)
  }
  const none = await cli(1, ['help'], { env: { PATH: dir }, file: '/bin/sh', before: ['fieldapply'] })
  assert.match(none.err, /needs Node 22 or later/)
})

test('CLI and the Mac launcher refuse a Node that is too old and say what to install', async (t) => {
  const dir = folder(t)
  const shim = join(dir, 'old.cjs')
  writeFileSync(
    shim,
    `Object.defineProperty(process, 'version', { value: 'v18.0.0' })
    Object.defineProperty(process, 'versions', { value: { ...process.versions, node: '18.0.0' } })`,
  )
  const env = { NODE_OPTIONS: '--require=' + shim }
  const start = await cli(1, ['start'], { env })
  assert.equal(start.code, 1)
  assert.match(start.err, /^FieldApply needs Node 22 or later, and this is Node 18\.0\.0\. .*nodejs\.org/)
  assert.match((await cli(1, ['doctor'], { env })).out, /– Node 18\.0\.0 is too old/)

  // Except that pausing an app that runs on a newer Node still works.
  const { port } = await app(t)
  const paused = await cli(port, ['pause'], { env })
  assert.deepEqual([paused.code, /paused for every profile/.test(paused.out)], [0, true])
  assert.equal((await cli(port, ['status'], { env })).code, 1)

  // The launcher with a stand-in app, an old Node where Homebrew puts it and other ones after it.
  const home = join(dir, 'My Jobs')
  mkdirSync(join(home, 'bin'), { recursive: true })
  writeFileSync(join(home, 'bin/fieldapply.mjs'), "console.log('ran ' + process.argv[2])")
  const old = join(dir, 'old-node')
  writeFileSync(old, `#!/bin/sh\nNODE_OPTIONS='--require=${shim}' exec '${process.execPath}' "$@"\n`)
  chmodSync(old, 0o755)
  const launch = async (second) => {
    const file = join(home, 'Open.command')
    const text = readFileSync('Open FieldApply.command', 'utf8')
    writeFileSync(
      file,
      text.replace('/opt/homebrew/bin/node', `"${old}"`).replace('/usr/local/bin/node', `"${second}"`),
    )
    return cli(1, [], { file: '/bin/zsh', before: [file], env: { PATH: '/usr/bin:/bin' } })
  }
  if (existsSync('/bin/zsh')) {
    assert.equal((await launch(process.execPath)).out, 'ran start\n')
    assert.match((await launch(old)).out, /needs Node 22 or later[\s\S]*nodejs\.org/)
  }
})

test('CLI tells a free port from a paused app and from another program', async (t) => {
  const listen = (server) =>
    new Promise((resolve) =>
      server.listen(0, '127.0.0.1', () => (t.after(() => server.close()), resolve(server.address().port))),
    )
  const other = await listen(createServer((req, res) => res.end('<h1>Something else</h1>')))
  const raw = await listen(createSocket((socket) => socket.end('hello\n')))
  // A paused app still accepts connections. It just never answers.
  const paused = await listen(createSocket((socket) => t.after(() => socket.destroy())))
  for (const port of [other, raw]) {
    const r = await cli(port, ['status'])
    assert.equal(r.code, 1)
    assert.match(r.err, new RegExp(`^Another program is using port ${port}, .*Close that program`))
  }
  assert.match((await cli(paused, ['status'])).err, /without answering.*Control-Z.*Close that window/)
  const doctor = await cli(paused, ['doctor'])
  assert.match(doctor.out, /– App can’t be reached at .*\n {6}Something is holding port/)
  assert.doesNotMatch(doctor.out, /fieldapply start/)
  assert.match(JSON.parse((await cli(other, ['doctor', '--json'])).out).problem, /Another program/)
  const gone = createSocket()
  const free = await listen(gone)
  await new Promise((resolve) => gone.close(resolve))
  assert.match((await cli(free, ['status'])).err, /^FieldApply is offline\. Start it with/)
  assert.match((await cli(free, ['doctor'])).out, /– App is not running\n {6}\.\/fieldapply start/)
})

// A copy of the app with its own usual port, for commands that insist on that port. It can't open a browser.
async function installed(t) {
  const dir = join(folder(t), 'FieldApply')
  const spare = createSocket()
  await new Promise((resolve) => spare.listen(0, '127.0.0.1', resolve))
  const port = spare.address().port
  await new Promise((resolve) => spare.close(resolve))
  for (const name of ['bin', 'lib', 'public', 'server.mjs', 'package.json', 'fieldapply'])
    cpSync(name, join(dir, name), { recursive: true })
  for (const name of ['bin/fieldapply.mjs', 'server.mjs']) {
    const text = readFileSync(join(dir, name), 'utf8').replaceAll('4248', String(port))
    writeFileSync(join(dir, name), text)
  }
  const modules = ['node_modules', '../auto_apply/node_modules'].find((path) => existsSync(path))
  symlinkSync(realpathSync(modules), join(dir, 'node_modules'))
  const stubs = join(dir, 'stubs')
  mkdirSync(stubs)
  for (const name of ['open', 'xdg-open'])
    writeFileSync(join(stubs, name), `#!/bin/sh\necho opened >> '${join(dir, 'opened')}'\n`, { mode: 0o755 })
  const env = { PATH: stubs + ':' + process.env.PATH, FIELDAPPLY_BROKER_URL: '' }
  const run = (args, more) => cli(port, args, { file: join(dir, 'fieldapply'), env: { ...env, ...more } })
  const open = async (more) => {
    const child = spawn(process.execPath, ['bin/fieldapply.mjs', 'serve'], {
      cwd: dir,
      env: { ...process.env, ...env, ...more },
    })
    t.after(() => child.kill('SIGKILL'))
    const ended = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })))
    await new Promise((resolve) => child.stdout.once('data', resolve))
    return { child, ended }
  }
  return { dir, port, run, open, opened: () => existsSync(join(dir, 'opened')) }
}

test('CLI start says when the open app does not use the sponsor address', { timeout: 30000 }, async (t) => {
  const { dir, run, open, opened } = await installed(t)
  const first = await open()
  const again = await run(['serve'])
  assert.deepEqual([again.code, /already running/.test(again.out)], [0, true])
  const sponsor = { FIELDAPPLY_BROKER_URL: 'https://sponsor.example' }
  const late = await run(['start'], sponsor)
  assert.equal(late.code, 1)
  assert.match(
    late.err,
    /not with the sponsor address https:\/\/sponsor\.example\..*Stop it first: press Control-C/,
  )
  writeFileSync(join(dir, 'sponsor.json'), '{"origin":"https://sponsor.example"}')
  assert.equal((await run(['start'])).code, 1)
  assert.ok(!opened(), 'the message is not hidden behind a browser window')
  assert.equal((await run(['status'])).code, 0, 'the open app keeps running')
  first.child.kill('SIGTERM')
  assert.deepEqual(await first.ended, { code: 0, signal: null })
  const second = await open(sponsor)
  assert.equal((await run(['serve'], sponsor)).code, 0)
  second.child.kill('SIGTERM')
  await second.ended
})

test('CLI stops the app when its window closes, also after a form check', { timeout: 30000 }, async (t) => {
  const { run, open } = await installed(t)
  const { child, ended } = await open()
  assert.equal((await run(['practice'])).code, 0)
  child.kill('SIGHUP')
  assert.deepEqual(await ended, { code: 0, signal: null })
  assert.match((await run(['status'])).err, /offline/)
})

test('CLI mistakes are explained in the words that were typed', async (t) => {
  const { engine, port } = await app(t)
  const cases = [
    [['bogus'], /^There is no "bogus" command\. Run \.\/fieldapply help/],
    [['show'], /^show needs a job ID\. Run \.\/fieldapply jobs/],
    [['add'], /^add needs a link to a job/],
    [['show', 'a', 'b'], /^show does not take "b"/],
    [['show', 'sample:nope', '--demo'], /^No job in this profile has that ID\. The jobs command/],
    [['jobs', 'greenhouse:acme:1'], /run \.\/fieldapply show greenhouse:acme:1/],
    [['search', 'Nurse'], /in quotes: \.\/fieldapply search --query "Nurse"/],
    [['search', '--query', 'Registered', 'Nurse'], /--query "Registered Nurse"/],
    [['search', '--demo'], /^search does not use --demo\./],
    [['status', '--query', 'x'], /^status does not use --query\./],
    [['jobs', '--profile', 'nope'], /^No profile has that ID\. The profiles command/],
    [['jobs', '--limit', '99'], /^Invalid limit\. Use a whole number from 1 to 50\./],
    [['jobs', '--limit', 'ten'], /from 1 to 50/],
    [['jobs', '--sort'], /^There is no --sort flag\./],
    [['jobs', '--json=1'], /^--json does not take a value\./],
    [['jobs', '--query', '--saved'], /^--query needs a value after it\./],
    [['agent'], /agent claude\. The choices are claude, codex, prompt and config/],
    [['start'], /always runs on port/],
  ]
  for (const [args, message] of cases) {
    const r = await cli(port, args)
    assert.equal(r.code, 1, args.join(' '))
    assert.match(r.err || r.all, message)
    assert.equal(r.err.trim().split('\n').length, 1)
  }
  assert.match(JSON.parse((await cli(port, ['bogus', '--json'])).err).error, /no "bogus" command/)
  assert.doesNotMatch((await cli(port, ['bog\u001b[31mus'])).err, /\u001b/)
  assert.equal(engine.view('demo').jobs.filter((j) => j.saved).length, 0)
  // Flags that say what is already true are fine.
  assert.deepEqual(toArgs('practice', [], { demo: true }), {})
  assert.deepEqual(toArgs('shortlist', ['a'], { demo: true, remove: true }), {
    profile: 'demo',
    saved: false,
    job: 'a',
  })
})
test('CLI help covers every command and is right about flags', async () => {
  for (const flag of ['-h', '--help', 'help']) {
    const { code, out } = await cli(1, [flag])
    assert.equal(code, 0)
    for (const { name } of tools) assert.match(out, new RegExp('fieldapply ' + name.split('_')[1]))
  }
  const { out } = await cli(1, ['help'])
  const takes = (key) => tools.filter((x) => x.inputSchema.properties[key]).map((x) => x.name.split('_')[1])
  const both = out.match(/Both work with (.*)\./)[1].split(/, | and /)
  const named = [...both, 'refresh', 'add', 'pause']
  assert.deepEqual(takes('profile').sort(), named.sort())
  assert.deepEqual(takes('limit').sort(), ['history', 'jobs', 'search'])
  for (const status of tools.find((x) => x.name === 'fieldapply_jobs').inputSchema.properties.status.enum)
    assert.ok(out.includes(status))
})

test('Download runs on its own and its README covers what can go wrong', async (t) => {
  // Packaging exports the last commit, so do it in a throwaway one.
  const dir = join(folder(t), 'src')
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' })
  for (const name of ['bin', 'lib', 'public', 'server.mjs', 'package.json', 'fieldapply', '.gitignore'])
    cpSync(name, join(dir, name), { recursive: true })
  cpSync('Open FieldApply.command', join(dir, 'Open FieldApply.command'))
  git('init', '-q')
  git('add', '-A')
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@example.invalid',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'x',
  )
  const readme = (...origin) => {
    execFileSync(process.execPath, ['bin/package-client.mjs', ...origin], { cwd: dir, stdio: 'ignore' })
    return execFileSync('unzip', ['-p', 'dist/FieldApply.zip', 'FieldApply/README.md'], {
      cwd: dir,
      encoding: 'utf8',
    })
  }
  const plain = readme()
  assert.match(plain, /Privacy & Security[\s\S]*Open Anyway/)
  assert.match(plain, /open the Terminal app[\s\S]*drag this folder/)
  assert.match(plain, /choose Help and then\n"Try a practice run"/)
  assert.match(plain, /stop FieldApply first[\s\S]*\$env:FIELDAPPLY_BROKER_URL="https/)
  assert.doesNotMatch(plain, /—/)
  assert.match(readme('https://sponsor.example'), /sponsored by https:\/\/sponsor\.example/)
  execFileSync('unzip', ['-q', 'dist/FieldApply.zip', '-d', 'My Files'], { cwd: dir })
  const home = join(dir, 'My Files/FieldApply')
  assert.match((await cli(1, ['help'], { file: join(home, 'fieldapply') })).out, /Start here/)
  await import(pathToFileURL(join(home, 'server.mjs')))
})

test('CLI answers simple commands in sentences', async () => {
  assert.match(format({ simulation: true, counts: { submitted: 1 } }), /made-up jobs.*\n +1 {2}Submitted/)
  const read = { title: 'Nurse', status: 'new', checked: true, checks: [], prompts: [], url: 'https://x' }
  assert.match(format({ ...read, id: 'a' }, 'inspect'), /form asks nothing new, so you can approve it/)
  assert.equal(format({ saved: true }), 'Saved.')
  assert.equal(format({ saved: false }), 'No longer saved.')
  assert.match(format({ jobId: 'lever:a:1', duplicate: false }), /^Added .*show lever:a:1$/)
  assert.match(format({ jobId: 'lever:a:1', duplicate: true }), /already on your list/)
})
