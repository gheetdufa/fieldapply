import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approval, plan } from '../lib/answers.mjs'
import { resources } from '../lib/assets.mjs'
import { browser, closeBrowser } from '../lib/browser.mjs'
import { contains, list, places, statesIn } from '../lib/catalog.mjs'
import {
  active,
  assess,
  licenseIssue,
  missing,
  newProfile,
  regions,
  sanitizeProfile,
  starterProfile,
} from '../lib/domain.mjs'
import { createEngine } from '../lib/engine.mjs'
import { readControls } from '../lib/controls.mjs'
import { employer, readBoard } from '../public/employers.js'
import { readable } from '../public/html.js'
import { prose } from '../public/prose.js'
import { board, discover, getJSON, importPosting, normalize } from '../lib/boards.mjs'
import { start } from '../server.mjs'

after(closeBrowser)
const folder = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-rules-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
// The profile form of a new profile, in a real browser, without a network.
async function editor(t) {
  const app = await start({ dir: folder(t), offline: true, port: 0 })
  const page = await (await browser()).newPage({ viewport: { width: 1200, height: 900 } })
  page.setDefaultTimeout(4500)
  t.after(async () => {
    await page.close()
    await app.close()
  })
  await page.goto(app.url)
  await page.getByRole('button', { name: 'Set up profile', exact: true }).click()
  const box = (name) => page.getByLabel('Add to ' + name)
  const chips = (name) => page.locator('[data-tokens]', { has: box(name) }).locator('.chosen span')
  return { app, page, box, chips: (name) => chips(name).allTextContents() }
}
const search = (more) => ({ ...newProfile('custom'), titles: 'Nurse', ...more })
const job = (more) => ({ title: 'Nurse', location: 'Boston, MA', description: 'Look after people.', ...more })

test('Rules: every search word is matched as typed, and one already saved can’t lock the app', (t) => {
  for (const word of ['Manager {2}', 'C++ (Senior)', '[a-z', 'a|b', '\\d', '$^', '{', '*?'])
    for (const field of ['titles', 'exclude'])
      assert.doesNotThrow(() => assess(search({ [field]: word }), job({ title: 'Store Manager 2' })), word)
  assert.equal(contains('Manager {2} nights', 'manager {2}'), true)
  assert.equal(contains('Manager 2', 'Manager {2}'), false)
  const dir = folder(t)
  createEngine(dir)
  const path = join(dir, 'profiles.json')
  const data = JSON.parse(readFileSync(path, 'utf8'))
  Object.assign(data.profiles[0].profile, { titles: '*', exclude: 'Manager {2}' })
  data.profiles[0].jobs.push({ ...job(), id: 'x', kind: 'greenhouse', slug: 'x', status: 'new' })
  writeFileSync(path, JSON.stringify(data))
  assert.equal(createEngine(dir).view().jobs.length, 1)
})
test('Rules: words match with or without accents, and in scripts that have no spaces', () => {
  for (const [text, word] of [
    ['Zürich, Schweiz', 'Zurich'],
    ['Zurich, Switzerland', 'Zürich'],
    ['Sao Paulo, Brazil', 'São Paulo'],
    ['Łódź', 'Lodz'],
    ['O’Brien Foods', "o'brien"],
    ['注册护士', '护士'],
    ['Java工程师', '工程师'],
    ['ممرضة مسجلة', 'ممرضة'],
    ['Full-stack developer', 'full stack'],
  ])
    assert.equal(contains(text, word), true, word)
  for (const [text, word] of [
    ['Warranty Clerk', 'war'],
    ['Learning Lead', 'earn'],
    ['Nurse', '\u0301'],
    ['Nurse', ' '],
  ])
    assert.equal(contains(text, word), false, word)
  assert.deepEqual(list('护士，设计师、教师；厨师'), ['护士', '设计师', '教师', '厨师'])
  assert.deepEqual(list('ممرضة، مهندس؛ طاه'), ['ممرضة', 'مهندس', 'طاه'])
  assert.deepEqual(list(' a, b;a\nc ,'), ['a', 'b', 'c'])
})
test('Rules: the browser gets the shared word rules, and they need nothing from Node', () => {
  const [path, type] = resources['/catalog.js']
  const source = readFileSync(new URL('../public/' + path, import.meta.url), 'utf8')
  assert.equal(type, 'text/javascript')
  assert.doesNotMatch(source, /^import /m)
})
test('Rules: nurses are found under the usual names, and a different name is confirmed first', () => {
  const find = (titles, title) => assess(search({ titles }), job({ title }))
  for (const typed of ['RN', 'rn', 'Nurse', 'nurses', 'Nursing', 'Registered Nurse'])
    for (const title of ['Registered Nurse, ICU', 'RN - Nights']) assert.ok(find(typed, title), typed)
  assert.deepEqual(find('Nurse', 'School Nurse').checks, [])
  assert.match(find('RN', 'Registered Nurse').checks[0], /“RN”/)
  for (const title of ['Nurse Practitioner', 'Licensed Practical Nurse', 'Nursing Assistant', 'Intern'])
    assert.equal(find('RN', title), null, title)
  assert.equal(
    assess(search({ titles: 'RN', exclude: 'ICU' }), job({ title: 'Registered Nurse, ICU' })),
    null,
  )
  for (const typed of ['RN', 'nurses', 'Nursing'])
    assert.match(starterProfile('general', typed).boards, /greenhouse:honor/, typed)
  assert.doesNotMatch(starterProfile('general', 'Harpist').boards, /greenhouse:honor/)
})
test('Rules: a city with its state or country is one place, and lists of places still work', () => {
  for (const [typed, expected] of [
    ['Springfield, MA', ['Springfield, MA']],
    ['Boston, Chicago', ['Boston', 'Chicago']],
    ['Boston, MA, Chicago, IL', ['Boston, MA', 'Chicago, IL']],
    ['Boston, New York, Chicago', ['Boston', 'New York', 'Chicago']],
    ['New York, Boston, MA', ['New York', 'Boston, MA']],
    ['Albany, New York', ['Albany, New York']],
    ['MA, RI, CT', ['MA', 'RI', 'CT']],
    ['Texas, Florida', ['Texas', 'Florida']],
    ['Remote, TX', ['Remote', 'TX']],
    ['Washington DC', ['Washington, DC']],
    ['Lebanon, NH', ['Lebanon, NH']],
    ['Toronto, ON, Canada; Berlin, DE', ['Toronto, ON, Canada', 'Berlin, DE']],
    ['Berlin, Deutschland', ['Berlin, Deutschland']],
    ['Paris, London, Berlin', ['Paris', 'London', 'Berlin']],
    ['Boston; MA', ['Boston', 'MA']],
  ]) {
    assert.deepEqual(places(typed), expected)
    // Saving the chips and reading them back changes nothing.
    assert.deepEqual(places(places(typed).join('; ')), expected)
  }
})
test('Rules: a job matches a typed place only when it is there', () => {
  const near = (locations, location) => !!assess(search({ locations }), job({ location }))
  for (const [typed, location] of [
    ['Boston, MA', 'Boston, MA'],
    ['Boston, MA', 'Hybrid - Boston, MA / New York, NY'],
    ['Falls Church, VA', 'Falls Church'],
    ['Washington, DC', 'Washington, D.C.'],
    ['New York, NY', 'New York City'],
    ['Portland, OR', 'Portland, Oregon, United States'],
    ['Toronto, CA', 'Toronto, ON'],
    ['London, UK', 'London, United Kingdom'],
    ['California, USA', 'San Francisco, CA'],
    ['Zurich', 'Zürich, Schweiz'],
    ['Boston, Chicago', 'Chicago, IL'],
    ['MA', 'Boston, MA'],
    ['massachusetts', 'Boston, MA'],
    ['New York', 'Buffalo, NY'],
    ['Delaware', 'Newark, DE'],
    ['Milan, Italy', 'Milan, MI, Italy'],
  ])
    assert.equal(near(typed, location), true, typed + ' in ' + location)
  for (const [typed, location] of [
    ['Worcester, MA', 'Boston, MA'],
    ['Chicago, IL', 'Oak Brook, IL'],
    ['Portland, OR', 'Portland, ME'],
    ['Portland, OR', 'Salem, OR'],
    ['Washington, DC', 'Seattle, WA'],
    ['WA', 'Washington, DC'],
    ['New York, NY', 'Buffalo, NY'],
    ['Toronto, CA', 'San Francisco, CA'],
    ['London, UK', 'Manchester, UK'],
    ['Berlin, DE', 'Wilmington, DE'],
    ['Bengaluru, IN', 'Indianapolis, IN'],
    ['Delaware', 'Berlin, DE'],
    ['California', 'Toronto, CA'],
    ['OR', 'London OR Dublin'],
    ['Michigan', 'Milan, MI, Italy'],
    ['Boston, MA', 'Remote'],
  ])
    assert.equal(near(typed, location), false, typed + ' in ' + location)
  assert.deepEqual(statesIn('New York, NY; Washington, DC; US-CA-Remote'), ['NY', 'DC', 'CA'])
})
test('Rules: locations keep a typed city and state in one chip', async (t) => {
  const { app, page, box, chips } = await editor(t)
  await box('locations').click()
  await page.keyboard.type('Springfield, MA')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Denver, Austin, TX')
  await page.keyboard.press('Enter')
  assert.deepEqual(await chips('locations'), ['Springfield, MA', 'Denver', 'Austin, TX'])
  await page.getByRole('button', { name: 'Remove Denver', exact: true }).click()
  await page.getByRole('button', { name: 'Save profile', exact: true }).click()
  await page.waitForSelector('.hero')
  assert.equal(app.engine.view().profile.locations, 'Springfield, MA; Austin, TX')
})
test('Rules: the box above the list finds jobs by any words on the row', async (t) => {
  const { app, page } = await editor(t)
  const { id } = app.engine.view()
  const job = (i, title, company, location) => ({ id: 'x' + i, title, company, location, status: 'new' })
  await page.route('**/state?*', async (route) => {
    const response = await route.fetch()
    const jobs = [
      job(1, 'Registered Nurse', 'Acme', 'Boston, MA'),
      job(2, 'Café Manager', 'O’Brien Foods', 'Montréal, QC'),
      { ...job(3, 'Accountant', 'Foxglove', 'Austin, TX'), kind: 'smartrecruiters', mode: 'Hybrid' },
    ]
    await route.fulfill({ response, json: { ...(await response.json()), fresh: false, jobs } })
  })
  await page.goto('about:blank')
  await page.goto(app.url + '/#/jobs?profile=' + id)
  for (const [typed, count] of [
    ['', 3],
    ['nurse boston', 1],
    ['boston,  nurse', 1],
    ['Boston, MA', 1],
    ['acme nurse', 1],
    ['cafe', 1],
    ['montreal', 1],
    ["o'brien", 1],
    ['hybrid', 1],
    ['recruiter', 0],
    ['nurse austin', 0],
  ]) {
    await page.locator('#query').fill(typed)
    assert.equal(await page.locator('.listing').count(), count, typed)
  }
})
test('Rules: long lists are kept whole, or refused with a reason', () => {
  const words = Array.from({ length: 400 }, (_, i) => 'Operations Coordinator Level ' + i)
  for (const key of ['titles', 'exclude', 'locations'])
    assert.deepEqual(list(sanitizeProfile(search({ [key]: words.join(', ') }))[key]), words)
  for (const [key, value] of [
    ['exclude', 'a, '.repeat(9000)],
    ['city', 'a'.repeat(901)],
  ])
    assert.throws(
      () => sanitizeProfile(search({ [key]: value })),
      (error) => /save again/.test(error.message) && error.field === key,
    )
})
const person = { first: 'Riley', last: 'Okafor', email: 'riley@example.invalid', phone: '(202) 555-0143' }
const pdf = { sha: 'x' }
test('Rules: a phone needs a number and an email needs a full address before saving', () => {
  const save = (more) => sanitizeProfile(search({ ...person, ...more }))
  for (const phone of [
    '+34 612 34 56 78',
    '202.555.0143 ext. 12',
    '\u202a+1 (202) 555\u20110143\u202c',
    '٠١٢٣٤٥٦٧',
  ])
    assert.equal(save({ phone }).phone, phone)
  for (const phone of ['abc', 'riley@example.com', '12345', 'https://example.com/12345678'])
    assert.throws(
      () => save({ phone }),
      (error) => /phone number/.test(error.message) && error.field === 'phone',
    )
  assert.throws(() => save({ email: 'riley@example' }), { field: 'email', message: /full email address/ })
  // One saved before this check still counts as missing.
  assert.equal(missing(search({ ...person, boards: 'lever:x' }), pdf).length, 0)
  assert.equal(missing(search({ ...person, phone: 'abc', boards: 'lever:x' }), pdf).length, 1)
})
const field = (label, more) => ({
  key: 'q:' + label,
  label,
  type: 'text',
  options: [],
  required: true,
  ...more,
})
const planned = (profile, fields, job = { version: 'v' }) =>
  plan({ id: 'a', resume: pdf, profile: search({ ...person, ...profile }) }, job, [
    field('Resume', { type: 'file', resume: true }),
    ...fields,
  ])
const filled = ({ fill }) => fill.slice(1).map((f) => f.value)
test('Rules: the missing contact detail is named, and one name is enough once confirmed', () => {
  const lacks = (more) => missing(sanitizeProfile(search({ ...person, boards: 'lever:x', ...more })), pdf)
  assert.deepEqual(lacks({}), [])
  assert.deepEqual(lacks({ last: '' }), ['name, email and phone (last name missing)'])
  assert.deepEqual(lacks({ first: '', email: '' }), ['name, email and phone (first name, email missing)'])
  assert.deepEqual(lacks({ first: 'Suharto', last: '', full: 'Suharto' }), [])
  assert.equal(Object.hasOwn(sanitizeProfile(search({ full: ' ' })), 'full'), false)

  const names = [field('Full name'), field('Last name')]
  assert.deepEqual(filled(planned({}, names)), ['Riley Okafor', 'Okafor'])
  const one = planned({ first: 'Suharto', last: '', full: 'Suharto' }, names)
  assert.deepEqual(filled(one), ['Suharto'])
  assert.deepEqual(
    one.ask.map((f) => f.label),
    ['Last name'],
  )
  assert.deepEqual(filled(planned({ first: '小明', last: '王', full: '王小明' }, names)), ['王小明', '王'])
  assert.equal(planned({ last: '' }, names).ask.length, 2)
})
test('Rules: a question about US states is only answered with a US state', () => {
  const ask = [field('What US state do you currently reside in? *'), field('State of residence')]
  for (const [profile, values] of [
    [{ residence: 'Massachusetts', country: 'United States' }, ['Massachusetts', 'Massachusetts']],
    [{ residence: 'MA', country: 'USA' }, ['MA', 'MA']],
    [{ residence: 'Texas' }, ['Texas', 'Texas']],
    [{ residence: 'Galicia', country: 'España' }, ['Galicia']],
    [{ residence: 'Galicia' }, ['Galicia']],
    [{ residence: 'Georgia', country: 'Georgia' }, ['Georgia']],
    [{ residence: 'CA', country: 'Canada' }, ['CA']],
  ]) {
    const { ask: asked } = planned(profile, ask)
    assert.deepEqual(filled(planned(profile, ask)), values)
    assert.equal(asked.length, 2 - values.length)
  }
})
test('Rules: optional questions that stay blank are named and don’t affect the signature', () => {
  const form = [
    field('Why this job?', { type: 'textarea' }),
    field('Portfolio', { required: false }),
    field('Phone', { required: false }),
    field('LinkedIn', { required: false }),
    field('Cover letter', { type: 'file', required: false }),
    field('Send me news', { type: 'toggle', options: ['Yes'], required: false }),
    field('Years of experience', { required: false }),
    field('', { required: false }),
  ]
  const review = planned({}, form)
  assert.deepEqual(review.left, [
    { label: 'Portfolio', type: 'text' },
    { label: 'LinkedIn', type: 'text' },
    { label: 'Cover letter', type: 'file' },
    { label: 'Send me news', type: 'toggle' },
    { label: 'A question without a label', type: 'text' },
  ])
  assert.equal(review.ask.length, 2)
  assert.deepEqual(review.issues, [])
  const { signature } = approval(review, { 'q:Why this job?': 'It fits.' })
  assert.equal(signature, review.signature)
  assert.match(review.profile, /^[a-f0-9]{64}$/)
})
test('Rules: an answer the employer’s page would refuse is caught before approval', () => {
  const years = field('Years of experience', { type: 'number', limits: { min: '0', max: '60', step: '1' } })
  const pay = field('Hourly pay', { type: 'number', limits: { step: '0.01' } })
  const why = field('Why this job?', { type: 'textarea', limits: { maxlength: '10' } })
  const start = field('Start date', { type: 'date', limits: { min: '2026-01-01' } })
  const review = planned({}, [years, pay, why, start])
  const good = { [years.key]: '4', [pay.key]: '32.50', [why.key]: 'It fits.', [start.key]: '2026-02-01' }
  const approve = (more) => approval(review, { ...good, ...more })
  assert.deepEqual(approve({}).values, good)
  for (const [key, value, reason] of [
    [years.key, '-1', /less than 0/],
    [years.key, '61', /more than 60/],
    [years.key, 'four', /needs a number/],
    [why.key, 'It fits me well.', /at most 10 characters. Yours has 16/],
    [start.key, '2025-12-31', /before 2026-01-01/],
    [start.key, 'soon', /needs a date/],
  ])
    assert.throws(() => approve({ [key]: value }), reason)
  // Limits are not part of the signature, so approvals given before they were read still count.
  const form = ({ limits, ...rest }) => rest
  assert.equal(planned({}, [years, pay, why, start].map(form)).signature, review.signature)
  // A profile detail that doesn't fit becomes a question instead of a failed attempt.
  assert.equal(planned({}, [field('Phone', { limits: { maxlength: '10' } })]).ask.length, 1)
})
test('Rules: after a failed attempt the questions come back instead of the refused answers', () => {
  const form = [field('Describe your experience')]
  const job = { version: 'v', status: 'ready' }
  job.approval = approval(planned({}, form, job), { [form[0].key]: 'Nine years' })
  assert.deepEqual(filled(planned({}, form, job)), ['Nine years'])
  const again = planned({}, form, { ...job, status: 'manual' })
  assert.equal(again.ask.length, 1)
  assert.equal(again.signature, job.approval.signature)
})
test('Rules: a form’s own limits are read with its questions', async (t) => {
  const page = await (await browser()).newPage()
  t.after(() => page.close())
  await page.setContent(
    '<form><label>Pay <input type="number" name="pay" step="0.01" min="0"></label><label>Why <textarea name="why" maxlength="80"></textarea></label><label>Name <input name="name" maxlength="-1" min="3"></label><button>Submit</button></form>',
  )
  const { fields } = await page.locator('form').evaluate(readControls, {})
  assert.deepEqual(
    fields.map((f) => f.limits),
    [{ min: '0', step: '0.01' }, { maxlength: '80' }, undefined],
  )
})
const licensed = (more, credentials = [{}]) => ({
  ...newProfile('clinical'),
  allowExact: true,
  credentials: credentials.map((c) => ({
    type: 'LICSW',
    state: 'MA',
    expires: '2099-05-31',
    active: true,
    independent: true,
    ...c,
  })),
  ...more,
})
const therapist = (description, more) => job({ title: 'Therapist', location: 'Remote', description, ...more })

test('Rules: degrees, small words and D.C. are not read as another state’s license', () => {
  for (const [text, all, sure = all] of [
    ['LICSW with an active license and an MA or MSW degree is required.', []],
    ['LICSW OR LMHC with an active license.', []],
    ['Must hold an active license in Washington, D.C. to apply.', ['DC']],
    ['Licensed in Washington DC', ['DC']],
    ['Washington State license', ['WA']],
    ['MD or DO with a current license', []],
    ['Psychology, MA or PhD, and a license', []],
    ['An active MA license', ['MA'], []],
    ['Boston, MA license required', ['MA'], []],
    ['LICSW (MA) required', ['MA'], []],
    ['Licensed in OR', ['OR'], []],
    ['Licensed in NY, NJ or CT', ['NY', 'NJ', 'CT'], ['NY', 'NJ']],
    ['Active New York LCSW license', ['NY']],
  ]) {
    assert.deepEqual(regions(text), all, text)
    assert.deepEqual(regions(text, true), sure, text)
  }
})
test('Rules: a review is only skipped when the posting plainly names the licensed state', () => {
  const p = licensed({}, [{}, { state: 'DC' }])
  const look = (text, more) => assess(p, therapist(text, more))
  assert.deepEqual(look('Active Massachusetts LICSW license required.').checks, [])
  for (const text of [
    'LICSW with an active license and an MA or MSW degree is required.',
    'LICSW OR LMHC with an active license.',
    'An active MA LICSW license is required.',
    'Must hold an active LICSW license in Washington, D.C. to apply.',
  ]) {
    assert.equal(look(text).blocked, '', text)
    assert.ok(look(text).checks.length, text)
  }
  assert.ok(
    look('Active LICSW license in DC required.', { location: 'Washington, DC', title: 'Therapist' }).checks
      .length,
  )
  assert.match(look('Active Oregon LCSW license required.').blocked, /require an Oregon license/)
  assert.match(look('Active Texas LCSW license required.').blocked, /require a Texas license/)
  // Nothing the person can act on beside a listing that is on hold.
  assert.doesNotMatch(look('Active Texas LCSW license required.').checks.join(), /another license/)
})
test('Rules: a posting with another way in asks instead of staying on hold', () => {
  const p = licensed()
  for (const way of [
    'or eligible for licensure in Texas',
    'or be license-eligible',
    'Licensure by reciprocity is accepted',
    'Licensure by endorsement is accepted',
    'A Social Work Compact privilege is accepted',
    'or in the process of getting one',
    'or able to obtain a Texas license',
  ]) {
    const fit = assess(p, therapist(`Current Texas LCSW license required. ${way}.`))
    assert.equal(fit.blocked, '', way)
    assert.match(fit.checks.join(), /Posting references Texas/, way)
  }
})
test('Rules: a license written in full counts, and one that doesn’t count says why', () => {
  const save = (c) => sanitizeProfile(licensed({}, [c]))
  for (const [typed, type] of [
    ['Licensed Clinical Social Worker', 'LCSW'],
    ['licensed independent clinical social worker (LICSW)', 'LICSW'],
    ['L.C.S.W.', 'LCSW'],
    ['L.C.S.W.-C', 'LCSW-C'],
    ['Licensed Clinical Social Worker (LCSW-C)', 'LICENSED CLINICAL SOCIAL WORKER (LCSW-C)'],
    ['Licensed Professional Counselor', 'LICENSED PROFESSIONAL COUNSELOR'],
  ])
    assert.equal(save({ type: typed }).credentials[0].type, type)
  assert.throws(() => save({ expires: '0027-05-31' }), { field: 'expires', message: /four digits/ })
  assert.throws(() => save({ state: '' }), { field: 'state' })
  for (const [change, reason] of [
    [{}, /^$/],
    [{ expires: '2026-01-31' }, /^expired on Jan 31, 2026$/],
    [{ active: false }, /good standing/],
    [{ independent: false }, /independently/],
    [{ type: 'Therapist' }, /initials, like LCSW/],
  ]) {
    const p = save(change)
    assert.match(licenseIssue(p, p.credentials[0], '2026-06-01'), reason)
    assert.equal(active(p, '2026-06-01').length, reason.test('') ? 1 : 0)
  }
  const p = save({ expires: '2026-01-31' })
  assert.match(
    missing(p, null).join(),
    /clinical license \(your Massachusetts LICSW expired on Jan 31, 2026\)/,
  )
  assert.equal(
    licenseIssue({ ...p, field: 'general' }, { ...p.credentials[0], type: 'RN' }, '2026-01-01'),
    '',
  )
})
test('Rules: codes a board leaves in its text are shown as the characters they stand for', () => {
  for (const [text, shown] of [
    ['$72,500 &mdash; $160,000', '$72,500 — $160,000'],
    ['F&uuml;r unser B&uuml;ro &ndash; ab 52.000 &euro;', 'Für unser Büro – ab 52.000 €'],
    ['Pr&#xE4;mie, Stra&szlig;e, &Eacute;cole, ni&ntilde;o', 'Prämie, Straße, École, niño'],
    ['It&rsquo;s &#8220;fine&#8221;&hellip;', 'It’s “fine”…'],
    [
      '&nosuch; &constructor; &qacute; &#9999999; AT&T; R&D',
      '&nosuch; &constructor; &qacute; &#9999999; AT&T; R&D',
    ],
  ])
    assert.equal(readable(text), shown)
  assert.equal(prose('&lt;img src=x&gt;'), '<p>&lt;img src=x&gt;</p>')
})
test('Rules: a description shows its headings and items without stray marks', () => {
  const lines = (text) =>
    [...prose(text).matchAll(/<(h4|p)>(.*?)<\/\1>/g)].map(([, tag, line]) => [tag, line])
  assert.deepEqual(
    lines(
      '• Working Shift: • • • • You will work Monday through Friday. • • Requirements • Bilingual in Spanish • ' +
        'CPR certified • Collect specimens as ordered • ------ • What you’ll do • Plan the week • • • ',
    ),
    [
      ['h4', 'Working Shift:'],
      ['p', 'You will work Monday through Friday.'],
      ['h4', 'Requirements'],
      ['p', 'Bilingual in Spanish'],
      ['p', 'CPR certified'],
      ['p', 'Collect specimens as ordered'],
      ['h4', 'What you’ll do'],
      ['p', 'Plan the week'],
    ],
  )
  assert.match(prose(''), /^<p>This posting has no description here\./)
})
const links = {
  'https://boards.greenhouse.io/embed/job_board?for=acmeco': 'greenhouse:acmeco',
  'https://boards.greenhouse.io/embed/job_app?for=acmeco&token=77': 'greenhouse:acmeco',
  'https://jobs.smartrecruiters.com/oneclick-ui/company/BirchCo/publication/1234': 'smartrecruiters:BirchCo',
  'https://jobs.lever.co/embed': 'lever:embed',
}
test('Rules: a link to an embedded form gives the employer it names, or says it names none', () => {
  for (const [link, source] of Object.entries(links)) {
    assert.equal(readBoard(link), source)
    const { kind, slug } = board(link)
    assert.equal(kind + ':' + slug, source)
  }
  for (const link of [
    'https://boards.greenhouse.io/embed/job_app?token=77',
    'https://jobs.smartrecruiters.com/oneclick-ui/',
  ]) {
    assert.throws(() => readBoard(link), /doesn’t name an employer/)
    assert.throws(() => board(link))
  }
  assert.throws(() => readBoard('https://acme.wd5.myworkdayjobs.com/careers'), /“https:\/\/acme\.wd5/)
  assert.equal(employer('greenhouse:constructor').name, 'Constructor')
  assert.equal(employer('greenhouse:doordashusa').name, 'DoorDash')
})
test('Rules: a pasted list becomes one chip per line, and only the links that fail stay behind', async (t) => {
  const { page, box, chips } = await editor(t)
  const paste = (name, text) =>
    box(name).evaluate((input, text) => {
      input.focus()
      const clipboardData = new DataTransfer()
      clipboardData.setData('text', text)
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, text)
  const before = await chips('job titles')
  await paste('job titles', 'Barista\r\nBaker\n\nPastry Chef\n')
  assert.deepEqual(await chips('job titles'), [...before, 'Barista', 'Baker', 'Pastry Chef'])
  await paste('locations', 'Austin, TX\nBoston, MA')
  assert.deepEqual(await chips('locations'), ['Austin, TX', 'Boston, MA'])
  const known = await chips('employers')
  await paste(
    'employers',
    'https://boards.greenhouse.io/acme\nhttps://acme.wd5.myworkdayjobs.com/x\nhttps://jobs.lever.co/birch',
  )
  assert.deepEqual(await chips('employers'), [...known, 'Acme', 'Birch'])
  assert.equal(await box('employers').inputValue(), 'https://acme.wd5.myworkdayjobs.com/x')
  await page.getByText('“https://acme.wd5.myworkdayjobs.com/x” isn’t from a supported job board').waitFor()
})
test('Rules: holding Backspace stops at the chips', async (t) => {
  const { page, box, chips } = await editor(t)
  const before = await chips('job titles')
  await box('job titles').fill('No')
  for (let i = 0; i < 6; i++) await page.keyboard.down('Backspace')
  await page.keyboard.up('Backspace')
  assert.deepEqual(await chips('job titles'), before)
  assert.equal(await box('job titles').inputValue(), '')
  await page.keyboard.press('Backspace')
  assert.deepEqual(await chips('job titles'), before.slice(0, -1))
})
test('Rules: saved links keep the vacancy they name and lose only tracking', async () => {
  const add = async (url) => (await importPosting({ url, title: 'Ward Nurse' })).url
  for (const [typed, kept] of [
    ['https://jobs.trust.example/vacancy?ref=4711', 'https://jobs.trust.example/vacancy?ref=4711'],
    ['https://jobs.trust.example/v?source=7&utm_medium=x&gclid=y', 'https://jobs.trust.example/v?source=7'],
    ['https://jobs.trust.example/v?refId=9&trk=2', 'https://jobs.trust.example/v?refId=9&trk=2'],
    ['https://www.linkedin.com/jobs/view/9/?refId=a&trackingId=b', 'https://www.linkedin.com/jobs/view/9/'],
  ])
    assert.equal(await add(typed), kept)
})
test('Rules: a link that can’t be added says why, and only a missing title asks for one', async () => {
  const none = () => assert.fail('unexpected request')
  for (const [url, message, code] of [
    ['nonsense', /full link/, 'link'],
    ['http://jobs.trust.example/v?id=1', /starts with https/, 'link'],
    ['https://boards.greenhouse.io/acme', /single job/, 'link'],
    ['https://jobs.smartrecruiters.com/oneclick-ui/company/BirchCo/publication/1', /single job/, 'link'],
    ['https://jobs.trust.example/v?id=1', /Add the job’s title/, undefined],
  ])
    await assert.rejects(importPosting({ url }, none), (error) => {
      assert.match(error.message, message)
      assert.equal(error.code, code)
      return true
    })
  for (const [url, expected] of [
    ['http://boards.greenhouse.io/acme/jobs/7', /acme\/jobs\/7\?/],
    ['https://boards.greenhouse.io/embed/job_app?for=acme&token=7', /acme\/jobs\/7\?/],
  ]) {
    const saved = await importPosting({ url }, async (address) => {
      assert.match(address, expected)
      return { id: 7, title: 'Designer' }
    })
    assert.equal(saved.url, 'https://job-boards.greenhouse.io/acme/jobs/7')
  }
})
test('Rules: a closed job, a board that is down and a refusal are told apart', async (t) => {
  const real = globalThis.fetch
  t.after(() => (globalThis.fetch = real))
  const answer = (body, status) => (globalThis.fetch = async () => new Response(body, { status }))
  for (const [body, status, code] of [
    ['{}', 404, 'closed'],
    ['{}', 410, 'closed'],
    ['{}', 503, 'unreachable'],
    ['{}', 429, 'unreachable'],
    ['<html>', 200, 'unreachable'],
    ['{}', 403, 'refused'],
  ]) {
    answer(body, status)
    await assert.rejects(getJSON('https://board.example/'), (error) => {
      assert.equal(error.code, code)
      assert.doesNotMatch(error.message, /\d|fetch|JSON|undefined/)
      return true
    })
  }
  for (const failure of [new TypeError('fetch failed'), new DOMException('Too slow', 'TimeoutError')]) {
    globalThis.fetch = async () => Promise.reject(failure)
    await assert.rejects(getJSON('https://board.example/'), { code: 'unreachable' })
  }
  const boards = 'greenhouse:acme\nlever:birch\nashby:cedar\nrecruitee:dune\nsmartrecruiters:Elm'
  answer('{}', 404)
  for (const { error } of (await discover(search({ boards }))).stats) assert.match(error, /No job board/)
  answer('{}', 200)
  for (const { error } of (await discover(search({ boards }))).stats) assert.match(error, /isn’t responding/)
})
test('One posting never changes what a place means for the next', () => {
  const p = { ...newProfile('general'), titles: 'Nurse', locations: 'Virginia' }
  const fits = (location) =>
    !!assess(
      p,
      normalize('greenhouse', 'acme', {
        id: 1,
        title: 'Nurse',
        content: 'Care.',
        location: { name: location },
      }),
    )
  assert.equal(fits('Northern Virginia, United States'), true)
  for (const other of ['Omaha, United States', 'Remote - United States', 'United States'])
    assert.equal(fits(other), false, other)
})
