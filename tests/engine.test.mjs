import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import { createEngine } from '../lib/engine.mjs'
import { checkDestination, normalize } from '../lib/boards.mjs'
import { inGroup } from '../public/status.js'
import { newProfile } from '../lib/domain.mjs'
import { start } from '../server.mjs'

const folder = () => mkdtempSync(join(tmpdir(), 'fa-engine-'))
const pdf = {
  name: 'cv.pdf',
  data: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
}
const person = {
  ...newProfile('general'),
  titles: 'Designer',
  boards: 'greenhouse:acme\ngreenhouse:birch',
  first: 'Test',
  last: 'Person',
  email: 'test@example.invalid',
  phone: '2025550100',
}
const posting = (slug, id) =>
  normalize('greenhouse', slug, {
    id,
    title: 'Designer ' + id,
    content: 'Make useful things.',
    location: { name: 'Boston, MA' },
  })
const search = async () => ({
  jobs: [posting('acme', 1), posting('acme', 2), posting('birch', 3)],
  stats: ['acme', 'birch'].map((s) => ({
    source: 'greenhouse:' + s,
    count: 1,
    total: 1,
  })),
  offsets: {},
})
const question = {
  signature: 's',
  ask: [{ key: 'q', label: 'Why?', type: 'text', options: [], required: true }],
  fill: [],
}
async function setup(driver, { dir = folder(), profile = person } = {}) {
  const e = createEngine(dir, {
    search,
    driver,
    importJob: async () => posting('acme', 1),
  })
  const { id } = e.view()
  const act = (op, more = {}) => e.action({ id, op, ...more })
  await act('save', { profile, resume: pdf })
  await act('refresh')
  const on = async (op, jobId, more = {}) =>
    act(op, { jobId, token: (await act('detail', { jobId })).token, ...more })
  const status = (jobId) => e.view(id).jobs.find((j) => j.id === jobId)?.status
  return { e, id, act, on, status, dir }
}
const [first, second, third] = ['acme:1', 'acme:2', 'birch:3'].map((x) => 'greenhouse:' + x)
const fail = (code) => Object.assign(Error('Down for a moment.'), { code })

test('Reading a form is never shown as an approval', async () => {
  const { e, on, status } = await setup(async () => ({
    status: 'ready',
    review: { signature: 's', ask: [], fill: [] },
  }))
  await on('inspect', first)
  assert.equal(status(first), 'new')
  assert.equal(e.view().jobs.find((j) => j.id === first).approved, false)
  await on('approve', first, { signature: 's', values: {}, confirm: true })
  assert.equal(status(first), 'ready')
  assert.equal(e.view().jobs.find((j) => j.id === first).approved, true)
})
test('A board that is down for a moment leaves approved jobs in the queue', async () => {
  let down = false
  const sent = []
  const { e, act, on, status } = await setup(async (a, j, { send, begin }) => {
    if (down) throw fail('unreachable')
    if (!send) return { status: 'questions', review: question }
    sent.push(j.id)
    begin([])
    return { status: 'submitted' }
  })
  await on('inspect', first)
  await on('approve', first, {
    signature: 's',
    values: { q: 'Because' },
    confirm: true,
  })
  down = true
  await act('arm', { confirm: 'APPLY', version: e.view().version })
  assert.equal(status(first), 'ready')
  assert.deepEqual(sent, [])
  await assert.rejects(on('inspect', second), /Down/)
  assert.equal(status(second), 'new')
  down = false
  await e.tick()
  assert.equal(sent[0], first)
})
test('A closed posting says so and is not handed to the person as work', async () => {
  const { on, status } = await setup(async () => {
    throw fail('closed')
  })
  await on('inspect', first)
  assert.equal(status(first), 'closed')
})
test('Undo brings back the status, the answers and the approval', async () => {
  const { act, on, status } = await setup(async () => ({
    status: 'questions',
    review: question,
  }))
  await on('inspect', first)
  await on('approve', first, {
    signature: 's',
    values: { q: 'Because' },
    confirm: true,
  })
  for (const op of ['skip', 'external']) {
    await on(op, first)
    assert.equal(status(first), op === 'skip' ? 'skipped' : 'external')
    await on('restore', first)
    assert.equal(status(first), 'ready')
    assert.deepEqual((await act('detail', { jobId: first })).approval.values, {
      q: 'Because',
    })
  }
  await act('save', { profile: { ...person, first: 'Other' } })
  assert.equal(status(first), 'new')
})
test('One person’s two searches never send the same posting twice, two people can', async () => {
  const sent = []
  const driver = async (a, j, { begin }) => {
    sent.push(a.profile.email + ' ' + j.id)
    begin([])
    return { status: 'submitted' }
  }
  const { e, act } = await setup(driver)
  await act('arm', { confirm: 'APPLY', version: e.view().version })
  await act('pause')
  assert.equal(sent.length, 3)
  for (const [label, email, more] of [
    ['Second search', 'TEST@example.invalid ', 0],
    ['Partner', 'partner@example.invalid', 3],
  ]) {
    const { id } = await act('create', { label })
    const other = (op, x = {}) => e.action({ id, op, ...x })
    await other('save', { profile: { ...person, email }, resume: pdf })
    const before = sent.length
    await other('arm', { confirm: 'APPLY', version: e.view(id).version })
    await other('pause')
    assert.equal(sent.length - before, more, label)
    if (!more) {
      assert.ok(e.view(id).jobs.every((j) => j.status === 'blocked'))
      const { fit } = await other('detail', { jobId: first })
      assert.match(fit.blocked, /already applied/)
    }
  }
})
test('An approval is refused when auto-apply changed since the person last looked', async () => {
  const sent = []
  const { e, act, on, status } = await setup(async (a, j, { send, begin }) => {
    if (!send || !j.approval) return { status: 'questions', review: question }
    sent.push(j.id)
    begin([])
    return { status: 'submitted' }
  })
  await on('inspect', first)
  await act('arm', { confirm: 'APPLY', version: e.view().version })
  const answer = { signature: 's', values: { q: 'Because' }, confirm: true }
  await assert.rejects(on('approve', first, { ...answer, live: false }), /just turned on/)
  assert.deepEqual(sent, [])
  assert.equal((await on('approve', first, { ...answer, live: true })).status, 'submitted')
  assert.equal(status(first), 'submitted')
})
test('A send cut off by a restart is recorded, and can be closed if it never arrived', async () => {
  const one = await setup(async () => ({
    status: 'questions',
    review: question,
  }))
  const path = join(one.dir, 'profiles.json')
  const data = JSON.parse(readFileSync(path, 'utf8'))
  data.profiles[0].jobs[0].status = 'submitting'
  writeFileSync(path, JSON.stringify(data))
  const e = createEngine(one.dir, {
    search,
    driver: async () => assert.fail('must not be sent again'),
  })
  const { id, history } = e.view()
  assert.equal(history[0].status, 'uncertain')
  const token = async () => (await e.action({ id, op: 'detail', jobId: first })).token
  await assert.rejects(e.action({ id, op: 'skip', jobId: first, token: await token() }), /may already/)
  await e.action({ id, op: 'unsent', jobId: first, token: await token() })
  assert.equal(e.view().jobs.find((j) => j.id === first).status, 'skipped')
  await e.action({ id, op: 'restore', jobId: first, token: await token() })
  assert.equal(e.view().jobs.find((j) => j.id === first).status, 'uncertain')
})
test('Changing employers keeps jobs from the ones that stay', async () => {
  const { e, act } = await setup(async () => ({
    status: 'questions',
    review: question,
  }))
  await act('save', {
    profile: { ...person, boards: 'greenhouse:acme\nlever:cedar' },
  })
  assert.deepEqual(
    e
      .view()
      .jobs.map((j) => j.id)
      .sort(),
    [first, second],
  )
  assert.ok(e.view().refreshed)
  assert.equal(e.view().stale, true)
  await act('refresh')
  assert.equal(e.view().stale, false)
})
test('Adding a link to a known job saves it', async () => {
  const { e, act } = await setup(async () => ({
    status: 'questions',
    review: question,
  }))
  assert.equal((await act('import', { url: 'https://boards.greenhouse.io/acme/jobs/1' })).duplicate, true)
  assert.equal(e.view().jobs.find((j) => j.id === first).saved, true)
})
test('History keeps every application however many checks came after it', async () => {
  const one = await setup(async () => ({
    status: 'questions',
    review: question,
  }))
  const path = join(one.dir, 'profiles.json')
  const data = JSON.parse(readFileSync(path, 'utf8'))
  const event = (status, more = {}) => ({
    time: '2026-01-01T00:00:00Z',
    day: 'x',
    id: first,
    title: 't',
    company: 'c',
    status,
    ...more,
  })
  data.profiles[0].history = [
    ...Array.from({ length: 400 }, () => event('questions')),
    event('submitted'),
    event('submitting', { attempt: true }),
  ]
  writeFileSync(path, JSON.stringify(data))
  assert.deepEqual(
    createEngine(one.dir)
      .view()
      .history.slice(-2)
      .map((e) => e.status),
    ['submitted', 'submitting'],
  )
})
test('An odd address from another site cannot stop the server, and localhost leads to the app', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const { port } = new URL(app.url)
  const visit = (path, host = '127.0.0.1:' + port) =>
    new Promise((done, reject) =>
      request({ port, host: '127.0.0.1', path, headers: { host } }, (res) => done(res.resume()))
        .on('error', reject)
        .end(),
    )
  try {
    assert.equal((await visit('//')).statusCode, 403)
    const page = await visit('/')
    assert.equal(page.statusCode, 200)
    assert.equal(page.headers['cross-origin-resource-policy'], 'same-origin')
    assert.equal((await visit('/', 'localhost:' + port)).headers.location, app.url + '/')
    assert.equal((await visit('/state', 'localhost:' + port)).statusCode, 403)
    assert.equal((await visit('/', 'evil.example')).statusCode, 403)
  } finally {
    await app.close()
  }
})
test('Ashby jobs are found and tracked, and left to the person to apply for', async () => {
  const link = 'https://jobs.ashbyhq.com/acme/0b1f2c3d-0000-4000-8000-000000000001/application'
  const item = normalize('ashby', 'acme', {
    id: '0b1f2c3d-0000-4000-8000-000000000001',
    title: 'Designer',
    descriptionPlain: 'Design things.',
    location: 'Remote',
  })
  assert.equal(item.url, link)
  assert.equal(item.manualOnly, true)
  assert.equal(checkDestination(item, link), false)
  assert.equal(inGroup({ status: 'manual', manualOnly: true }, 'review'), true)
})
test('A job checked before a license ran out waits for the person again', async () => {
  const sent = []
  const driver = async (a, j, { send, begin }) => {
    if (!send) return { status: 'ready', review: { signature: 's', profile: 'before', ask: [], fill: [] } }
    sent.push(j.id)
    begin([])
    return { status: 'submitted' }
  }
  const { e, act, on, status } = await setup(driver, { profile: { ...person, boards: 'greenhouse:acme' } })
  await on('inspect', first)
  // The next look finds a review made with an older set of current licenses.
  const again = await act('detail', { jobId: first })
  assert.equal(again.review, undefined)
  assert.match(again.note, /ran out/)
  assert.equal(status(first), 'new')
  await act('arm', { confirm: 'APPLY', version: e.view().version })
  assert.equal(sent.includes(first), false)
  assert.equal(sent.includes(second), true)
})
test('A job whose send button may have been pressed never returns to the queue', async () => {
  let sends = 0
  const { e, act, on, status, dir } = await setup(async (a, j, { send, begin }) => {
    if (!send) return { status: 'ready', review: { signature: 's', ask: [], fill: [] } }
    sends++
    begin([])
    throw Error('Lost contact.')
  })
  await on('inspect', first)
  await on('approve', first, { signature: 's', values: {}, confirm: true })
  await act('arm', { confirm: 'APPLY', version: e.view().version })
  await act('pause')
  assert.equal(status(first), 'uncertain')
  // Two windows: it never arrived in one, applied and taken back in the other.
  await on('unsent', first)
  await on('restore', first)
  assert.equal(status(first), 'uncertain')
  await on('external', first)
  // Older versions did not keep where a job was before it was marked.
  const file = join(dir, 'profiles.json')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  for (const j of data.profiles[0].jobs) delete j.before
  writeFileSync(file, JSON.stringify(data))
  const later = createEngine(dir, { search, driver: async () => assert.fail('must not send') })
  const { id } = later.view()
  const { token } = await later.action({ id, op: 'detail', jobId: first })
  await later.action({ id, op: 'restore', jobId: first, token })
  assert.equal(later.view().jobs.find((j) => j.id === first).status, 'uncertain')
  assert.ok(sends > 0)
})
