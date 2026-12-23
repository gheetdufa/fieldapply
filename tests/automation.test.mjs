import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEngine } from '../lib/engine.mjs'
import { sample, sampleJob } from '../lib/sample.mjs'
import { processForm, browser, closeBrowser } from '../lib/browser.mjs'
import { approval } from '../lib/answers.mjs'
import { readControls } from '../lib/controls.mjs'
import { normalize } from '../lib/boards.mjs'
import { newProfile } from '../lib/domain.mjs'
import { start } from '../server.mjs'
const root = mkdtempSync(join(tmpdir(), 'fieldapply-tests-'))
const folder = () => mkdtempSync(join(root, 'case-'))
after(async () => {
  await closeBrowser()
  rmSync(root, { recursive: true, force: true })
})
function harness() {
  const attempts = [],
    posts = []
  const opts = {
    offline: true,
    send: true,
    begin: (f) => attempts.push(f),
    onPost: (b) => posts.push(b.toString()),
  }
  return { attempts, posts, opts }
}
test('Practice workflow submits once, asks for two sets of answers, and stops at a challenge', async () => {
  const h = harness(),
    e = createEngine(folder(), { offline: true, onPost: h.opts.onPost })
  const action = (op, props) => e.action({ id: 'demo', op, ...props })
  await action('run')
  assert.deepEqual(
    e.view('demo').jobs.map((j) => j.status),
    ['submitted', 'questions', 'questions', 'manual'],
  )
  assert.equal(h.posts.length, 1)
  assert.match(h.posts[0], /filename="Resume.pdf"/)
  assert.match(h.posts[0], /sam@example.invalid/)
  const j = await action('detail', { jobId: 'sample:license' })
  const msg = { jobId: j.id, token: j.token, signature: j.review.signature, confirm: true }
  await assert.rejects(action('approve', { ...msg, values: {} }), /Please answer/)
  await action('approve', { ...msg, values: { 'q:confirm': 'No' } })
  await action('run')
  assert.match(h.posts[1], /name="confirm"\s+No/)
  assert.doesNotMatch(h.posts[1], /\bYes\b/)
  const k = await action('detail', { jobId: 'sample:choices' })
  await action('approve', {
    jobId: k.id,
    token: k.token,
    signature: k.review.signature,
    confirm: true,
    values: { 'q:years': '0', 'q:shift': ['Evening'] },
  })
  await action('run')
  assert.match(h.posts[2], /name="years"\s+0/)
  assert.match(h.posts[2], /name="shift"\s+evening/)
  await action('run')
  assert.equal(h.posts.length, 3)
  assert.equal(e.view('demo').attempts, 3)
})
test('Preview and offline enforcement prevent external submissions', async () => {
  const a = sample(),
    h = harness()
  assert.equal((await processForm(a, a.jobs[0], { ...h.opts, send: false })).status, 'ready')
  await assert.rejects(processForm({ ...a, id: 'other' }, a.jobs[0], h.opts), /Network disabled/)
  await assert.rejects(processForm(a, { ...a.jobs[0], url: 'https://bad.example' }, h.opts), /destination/)
  assert.deepEqual(h.posts, [])
})
test('Radio No and exact custom combobox options round trip through browser', async () => {
  for (const [key, value] of [
    ['radio', 'No'],
    ['combo', 'LCSW'],
  ]) {
    const a = sample(),
      j = sampleJob(key),
      h = harness()
    const { review } = await processForm(a, j, h.opts)
    j.approval = approval(review, { [review.ask[0].key]: value })
    const r = await processForm(a, j, h.opts)
    assert.equal(r.status, 'submitted', r.note)
    assert.equal(h.attempts[0].find((f) => f.source === 'your answer').value, value)
    assert.equal(h.posts.length, 1)
  }
})
test('Dynamic required fields, stale form signatures and extra files stop before submit', async () => {
  const a = sample(),
    h = harness()
  for (const key of ['conditional', 'extra', 'challenge']) {
    const r = await processForm(a, sampleJob(key), h.opts)
    assert.equal(r.status, 'manual', key + ' ' + r.note)
  }
  const j = { ...sampleJob('simple'), review: { signature: 'stale' } }
  assert.equal((await processForm(a, j, h.opts)).status, 'questions')
  assert.deepEqual(h.posts, [])
})
test('Generic thank-you text is not a receipt', async () => {
  const h = harness()
  assert.equal((await processForm(sample(), sampleJob('uncertain'), h.opts)).status, 'uncertain')
  assert.equal(h.posts.length, 1)
})
test('Greenhouse validation shims are ignored and real controls remain visible', async () => {
  const p = await (await browser()).newPage()
  try {
    await p.setContent(
      '<form><div class="select-shell"><input role="combobox" id="question1" aria-label="License"><input required tabindex="-1" aria-hidden="true"></div><button>Submit application</button></form>',
    )
    const v = await p
      .locator('form')
      .evaluate(readControls, { question1: { label: 'License', choices: ['LCSW', 'Other'], required: true } })
    assert.equal(v.fields.length, 1)
    assert.equal(v.fields[0].required, true)
    assert.deepEqual(v.fields[0].options, ['LCSW', 'Other'])
  } finally {
    await p.close()
  }
})
test('Simulated live queue is capped, persisted, duplicate-safe and off on restart', async () => {
  // All IO is replaced here. No ATS is contacted.
  const dir = folder(),
    pdf = sample().resume,
    profile = {
      ...newProfile('custom'),
      first: 'Test',
      last: 'Applicant',
      email: 'smoke@example.invalid',
      phone: '2025550143',
      boards: 'greenhouse:fiction',
      titles: 'Curator',
      daily: 1,
    }
  let calls = 0
  const deps = {
    search: async () => ({
      jobs: [1, 2].map((id) =>
        normalize('greenhouse', 'fiction', {
          id,
          title: 'Curator',
          location: { name: 'Remote' },
          content: 'Manage the exhibit.',
        }),
      ),
      stats: [],
    }),
    driver: async (a, j, { begin }) => {
      begin([])
      calls++
      return { status: 'submitted' }
    },
  }
  const e = createEngine(dir, deps)
  const { id } = e.view()
  const action = (op, data) => e.action({ id, op, ...data })
  await action('save', { profile, resume: pdf })
  await action('refresh')
  assert.equal(calls, 0)
  await assert.rejects(action('arm', { confirm: 'no', version: e.view().version }))
  await action('arm', { confirm: 'APPLY', version: e.view().version })
  await e.tick()
  assert.equal(calls, 1)
  assert.equal(e.view().attempts, 1)
  assert.equal(e.view().jobs.filter((j) => j.status === 'submitted').length, 1)
  assert.equal(createEngine(dir, deps).view().armed, '')
  assert.equal(statSync(join(dir, 'profiles.json')).mode & 0o777, 0o600)
  await action('save', { profile: { ...profile, daily: 2 } })
  assert.equal(e.view().armed, '')
  await action('arm', { confirm: 'APPLY', version: e.view().version })
  assert.equal(calls, 2)
  const { id: second } = await action('create', { label: 'Second' })
  assert.equal(e.view(second).jobs.length, 0)
  assert.equal(e.view(second).resume, '')
  assert.equal(e.view(second).history.length, 0)
  assert.ok(readFileSync(join(dir, 'profiles.json'), 'utf8').includes('fiction'))
})
test('An interrupted submission is locked after restart', async () => {
  const dir = folder(),
    a = sample()
  const e = createEngine(dir, {
    search: async () => ({
      jobs: [
        normalize('greenhouse', 'clinic', {
          id: 55,
          title: 'Therapist',
          location: { name: 'Remote' },
          content: 'An active New York LCSW license is required.',
        }),
      ],
      stats: [],
    }),
    driver: async (a, j, { begin }) => {
      begin([])
      assert.equal(createEngine(dir, { offline: true }).view().jobs[0].status, 'uncertain')
      throw Error('interrupted')
    },
  })
  const id = e.view().id
  await e.action({ id, op: 'save', profile: a.profile, resume: a.resume })
  await e.action({ id, op: 'arm', confirm: 'APPLY', version: e.view().version })
  assert.equal(e.view().jobs[0].status, 'uncertain')
  await e.tick()
  assert.equal(e.view().attempts, 1)
})
test('UI saves a profile, switches to practice, answers an actual prompt and fits mobile', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const p = await (await browser()).newPage({ viewport: { width: 390, height: 820 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(4500)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  try {
    await p.goto(app.url)
    assert.equal((await fetch(app.url + '/state')).status, 403)
    await click('Set up profile')
    await p.locator('[name=first]').fill('Test')
    await p.locator('[name=phone]').fill('2025550143')
    await click('Add license')
    await p.locator('[name=type]').fill('LCSW')
    await p.locator('[name=state]').selectOption('NY')
    await p.locator('[name=expires]').fill('2038-01-01')
    await p.locator('[name=active]').check()
    await p.locator('[name=independent]').check()
    await p.locator('[name=pdf]').setInputFiles({
      name: 'test.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n%%EOF'),
    })
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    await click('Save profile')
    await p.waitForSelector('.hero')
    assert.equal(app.engine.view().profile.first, 'Test')
    assert.equal(app.engine.view().profile.credentials.length, 1)
    assert.equal(app.engine.view().resume, 'test.pdf')
    await click('Try a practice run')
    await click('Run simulation')
    await p.waitForSelector('.pill.submitted')
    await p.getByText('Outpatient Therapist', { exact: true }).click()
    await p.waitForSelector('#answers')
    assert.equal(await p.locator('#answers input[type=radio]').count(), 2)
    assert.equal(await p.locator('#answers input:checked').count(), 0)
    await p.locator('#answers').getByLabel('No', { exact: true }).check()
    await p.locator('#answers [name=confirm]').check()
    await click('Approve for the queue')
    await p.waitForSelector('dialog', { state: 'hidden' })
    await click('Run simulation')
    await p.waitForFunction(() => document.querySelectorAll('.pill.submitted').length === 2)
    assert.equal(app.engine.view().history.length, 0)
    assert.deepEqual(errors, [])
  } finally {
    await p.close()
    await app.close()
  }
})

test('Clinical screening waits for explicit answers and binds an approval to one job', async () => {
  const a = sample(),
    sent = []
  const search = async () => ({
    jobs: ['a', 'b'].map((id) =>
      normalize('greenhouse', 'practice', {
        id,
        title: 'Therapist',
        content: 'Active New York LCSW license required.',
        location: { name: 'New York' },
      }),
    ),
    stats: [],
  })
  const { plan } = await import('../lib/answers.mjs')
  const driver = async (applicant, job, { begin, send }) => {
    const review = plan(applicant, job, [
      { type: 'file', key: 'q:resume', resume: true, label: 'CV' },
      {
        type: 'select',
        label: 'Please confirm your current independent clinical license',
        options: ['Yes', 'No'],
        key: 'q:license',
        required: true,
      },
    ])
    if (review.ask.length) return { status: 'questions', review }
    assert.ok(send)
    sent.push(review.fill[1].value)
    begin([])
    return { status: 'submitted' }
  }
  const e = createEngine(folder(), { driver, search })
  const { id } = e.view()
  const action = (op, args) => e.action({ id, op, ...args })
  await action('save', { resume: a.resume, profile: { ...a.profile, allowExact: false } })
  await action('arm', { confirm: 'APPLY', version: e.view().version })
  const jobId = e.view().jobs[0].id
  assert.ok(e.view().jobs.every((j) => j.status === 'qualify'))
  await action('inspect', { jobId, token: (await action('detail', { jobId })).token })
  await e.tick()
  assert.deepEqual(sent, [])
  const { review, token } = await action('detail', { jobId })
  const args = { jobId, token, signature: review.signature, values: { 'q:license': 'Yes' } }
  await assert.rejects(action('approve', args))
  await action('approve', { ...args, confirm: true })
  await e.tick()
  assert.deepEqual(sent, ['Yes'])
  assert.equal(e.view().jobs.filter((j) => j.status === 'submitted').length, 1)
  await action('save', { profile: { ...a.profile, first: 'Another' } })
  await assert.rejects(action('approve', { ...args, confirm: true }), /changed/)
})
test('Pausing cancels a queued attempt before its commit point', async () => {
  const a = sample()
  let ready, release
  const start = new Promise((y) => {
      ready = y
    }),
    gate = new Promise((y) => {
      release = y
    })
  const e = createEngine(folder(), {
    search: async () => ({
      jobs: [
        normalize('greenhouse', 'fiction', {
          id: '7',
          title: 'Therapist',
          location: { name: 'NY' },
          content: 'An active New York LCSW license is required.',
        }),
      ],
      stats: [],
    }),
    driver: async (a, j, { begin }) => {
      ready()
      await gate
      begin([])
      return { status: 'submitted' }
    },
  })
  const id = e.view().id
  await e.action({ id, op: 'save', resume: a.resume, profile: a.profile })
  const running = e.action({ id, op: 'arm', confirm: 'APPLY', version: e.view().version })
  await start
  await e.action({ id, op: 'pause' })
  release()
  await running
  assert.equal(e.view().attempts, 0)
  assert.equal(e.view().armed, '')
})

test('copyable agent setup, disconnected credits, mobile saved filters and agent sync', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const p = await (await browser()).newPage({ viewport: { width: 390, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => p.getByRole('button', { name, exact: true }).click({ timeout: 4000 })
  try {
    await p.goto(app.url)
    await click('Agent setup')
    const prompt = await p.locator('#promptText').inputValue()
    assert.match(prompt, /fieldapply_status/)
    assert.match(prompt, /Ask before installing/)
    await click('Close')
    await click('Credits')
    await p.getByText('No sponsor connected', { exact: true }).waitFor({ timeout: 3000 })
    await click('Close')
    await click('Try a practice run')
    await p.waitForSelector('#results')
    const before = app.engine.revision()
    const j = await app.engine.action({ id: 'demo', op: 'detail', jobId: 'sample:license' })
    await app.engine.action({ id: 'demo', op: 'bookmark', jobId: j.id, saved: true, token: j.token })
    assert.notEqual(app.engine.revision(), before)
    await p.getByRole('button', { name: 'Saved 1', exact: true }).click({ timeout: 7500 })
    assert.equal(await p.locator('.listing').count(), 1)
    await p.locator('#query').fill('not a match')
    assert.equal(await p.locator('.listing').count(), 0)
    await p.locator('#query').fill('therapist')
    assert.equal(await p.locator('.listing').count(), 1)
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
  } finally {
    await p.close()
    await app.close()
  }
})
test('Interface review walks through each waiting job, undoes a skip and ends with a next step', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const p = await (await browser()).newPage({ viewport: { width: 1200, height: 860 } })
  p.setDefaultTimeout(4500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  try {
    await p.goto(app.url)
    await click('Try a practice run')
    await click('Run simulation')
    await click('Review one by one')
    await p.getByRole('heading', { name: 'Job 1 of 3' }).waitFor()
    await click('Skip job')
    await p.getByRole('heading', { name: 'Job 2 of 3' }).waitFor()
    assert.equal(app.engine.view('demo').jobs.filter((j) => j.status === 'skipped').length, 1)
    await click('Undo')
    await p.getByText('Put back on your list.').waitFor()
    assert.equal(app.engine.view('demo').jobs.filter((j) => j.status === 'skipped').length, 0)
    // Undo leads back to the job itself, questions and all.
    await p.getByRole('heading', { name: 'Job 1 of 3' }).waitFor()
    await click('Skip job')
    await p.getByRole('heading', { name: 'Job 2 of 3' }).waitFor()
    await click('Skip job')
    await p.getByRole('heading', { name: 'Job 3 of 3' }).waitFor()
    await click('Skip job')
    await p.getByRole('heading', { name: 'That was the last one' }).waitFor()
    await click('Back to practice')
    assert.equal(app.engine.view('demo').attempts, 1)
    assert.deepEqual(errors, [])
  } finally {
    await p.close()
    await app.close()
  }
})
test('Interface profile editor adds chips, reads board links, guards unsaved work and restores presets', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const p = await (await browser()).newPage({ viewport: { width: 1200, height: 900 } })
  p.setDefaultTimeout(4500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  try {
    await p.goto(app.url)
    await click('Set up profile')
    await p.locator('#setup [name=field]').selectOption('design')
    await p.getByLabel('Add to job titles').fill('Animator')
    await p.keyboard.press('Enter')
    await click('Remove Illustrator')
    await p.getByLabel('Add to employers').fill('https://example.com/jobs')
    await p.keyboard.press('Enter')
    await p.getByText('isn’t from a supported job board').waitFor()
    await p.getByLabel('Add to employers').fill('https://boards.greenhouse.io/acme/jobs/9')
    await p.keyboard.press('Enter')
    await click('Jobs')
    await p.getByRole('heading', { name: 'Save your changes?' }).waitFor()
    await click('Keep editing')
    await click('Save profile')
    await p.waitForSelector('.hero')
    const { profile } = app.engine.view()
    assert.match(profile.titles, /Animator/)
    assert.doesNotMatch(profile.titles, /Illustrator/)
    assert.match(profile.boards, /greenhouse:acme$/)
    assert.equal(profile.boards.split('\n').length, 6)
    assert.deepEqual(errors, [])
  } finally {
    await p.close()
    await app.close()
  }
})
test('Interface asks for the form tools before it touches a job', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const p = await (await browser()).newPage()
  p.setDefaultTimeout(4500)
  try {
    await p.route('**/state?*', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...(await response.json()), formChecks: false } })
    })
    await p.goto(app.url)
    await p.getByRole('button', { name: 'Try a practice run', exact: true }).click()
    await p.getByRole('button', { name: 'Run simulation', exact: true }).click()
    await p.getByRole('heading', { name: 'One install left' }).waitFor()
    assert.ok(app.engine.view('demo').jobs.every((j) => j.status === 'new'))
  } finally {
    await p.close()
    await app.close()
  }
})
test('Turning on auto-apply is refused when the profile changed behind the open window', async () => {
  const app = await start({ dir: folder(), offline: true, port: 0 })
  const p = await (await browser()).newPage()
  p.setDefaultTimeout(4500)
  try {
    const { id } = app.engine.view()
    const save = (first) =>
      app.engine.action({
        id,
        op: 'save',
        profile: {
          ...newProfile('design'),
          first,
          last: 'Person',
          email: 'test@example.invalid',
          phone: '2025550143',
        },
        resume: { name: 'cv.pdf', data: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') },
      })
    await save('First')
    const shown = app.engine.view(id).version
    await p.goto(app.url)
    await p.evaluate(() => {
      const button = document.createElement('button')
      button.dataset.act = 'enable'
      document.body.append(button)
      button.click()
    })
    await p.locator('#enable').waitFor()
    await save('Second')
    // The page has caught up with the change, but the window still shows the first name.
    await p.waitForResponse((r) => r.url().includes('/state'), { timeout: 9000 })
    await p.locator('#enable [name=confirm]').fill('APPLY')
    const [request] = await Promise.all([
      p.waitForRequest((r) => r.url().endsWith('/action')),
      p.getByRole('button', { name: 'Turn on and send' }).click(),
    ])
    assert.equal(request.postDataJSON().version, shown)
    await p.getByText('This profile changed after you opened that window.').waitFor()
    assert.equal(app.engine.view(id).armed, '')
  } finally {
    await p.close()
    await app.close()
  }
})
