import test from 'node:test'
import assert from 'node:assert/strict'
import { newProfile, sanitizeProfile, assess, regions, missing, active, jobVersion } from '../lib/domain.mjs'
import { board, normalize, checkDestination, discover, current } from '../lib/boards.mjs'
import { sample, sampleJob } from '../lib/sample.mjs'
import { plan, approval } from '../lib/answers.mjs'

test('No assumed state, credentials, workplace or license equivalence', () => {
  const p = newProfile()
  assert.equal(p.workMode, 'Any')
  assert.equal(p.residence, '')
  assert.deepEqual(p.credentials, [])
  assert.ok(missing(p, null).length)
  assert.ok(assess(p, sampleJob('1')).blocked)
  assert.equal(sanitizeProfile({ ...p, licenseRequired: false }).licenseRequired, true)
  const a = sample()
  assert.deepEqual(assess(a.profile, a.jobs[0]).checks, [])
  assert.ok(assess({ ...a.profile, allowExact: false }, a.jobs[0]).checks.length)
  a.profile.credentials[0].type = 'LCSW-C'
  assert.ok(assess(a.profile, a.jobs[0]).checks.length)
})
test('Expired, supervised or inactive cannot satisfy a clinical license gate', () => {
  for (const changes of [
    { expires: '2020-01-01' },
    { active: false },
    { independent: false },
    { type: 'RN' },
  ]) {
    const { profile: p } = sample()
    Object.assign(p.credentials[0], changes)
    assert.equal(active(p).length, 0)
    assert.ok(assess(p, sampleJob('1')).blocked)
  }
  const { profile } = sample()
  profile.credentials[0].expires = '2025-02-30'
  assert.throws(() => sanitizeProfile(profile))
})
test('Residence cannot authorize a different state, even for a remote job', () => {
  const { profile: p } = sample()
  p.residence = 'Oregon'
  const j = { ...sampleJob('1'), description: 'Active Oregon LCSW license required.', location: 'Remote' }
  assert.ok(assess(p, j).blocked.includes('Oregon'))
  assert.ok(assess(p, { ...j, description: 'LCSW required. Remote nationwide.' }).checks.length)
  assert.ok(assess(p, { ...j, description: 'New York or Oregon license required for LCSW.' }).checks.length)
  assert.deepEqual(regions('Based in West Virginia.'), ['WV'])
})
test('Clinical aliases and exclusions, location and other occupations', () => {
  const p = newProfile()
  assert.ok(assess(p, sampleJob('1', 'Contract Therapist')))
  assert.ok(assess(p, sampleJob('1', 'Case Manager')))
  assert.equal(assess(p, sampleJob('1', 'Physical Therapist')), null)
  assert.equal(assess({ ...p, workMode: 'Remote' }, sampleJob('1')), null)
  assert.ok(assess({ ...p, locations: 'NY' }, sampleJob('1')))
  const custom = { ...newProfile('custom'), titles: 'Museum curator' }
  const job = { title: 'Museum Curator', location: 'Anywhere', description: 'Prepare exhibits.' }
  assert.equal(assess(custom, job).checks.length, 0)
  assert.equal(assess(custom, sampleJob('1')), null)
  assert.ok(assess(newProfile('engineering'), { title: 'Backend Developer' }))
})
test('Discovery is restricted to known hosts and keeps distinct requisitions', async () => {
  assert.deepEqual(board('https://job-boards.greenhouse.io/clinic/jobs/15'), {
    kind: 'greenhouse',
    slug: 'clinic',
  })
  assert.throws(() => board('https://jobs.lever.co.example.com/fake'))
  assert.throws(() => board('lever:../x'))
  const gh = {
    title: 'Social Worker',
    content: '&lt;p&gt;Active license.&lt;/p&gt;',
    location: { name: 'Remote' },
  }
  const res = await discover(
    { ...newProfile(), boards: 'greenhouse:clinic\nlever:practice\nashby:group\ngreenhouse:bad' },
    {},
    async (url) => {
      if (url.includes('/bad/')) throw Error('not found')
      if (url.includes('greenhouse'))
        return {
          jobs: [
            { ...gh, id: 1 },
            { ...gh, id: 2 },
            { ...gh, id: 1 },
          ],
        }
      if (url.includes('lever'))
        return [{ id: 'abc', text: 'Therapist', categories: { location: 'Reno, NV' } }]
      return {
        jobs: [
          { id: 'xyz', isListed: true, title: 'LCSW' },
          { id: 'hidden', isListed: false, title: 'LCSW' },
        ],
      }
    },
  )
  assert.equal(res.jobs.length, 4)
  assert.equal(res.stats.filter((s) => s.error).length, 1)
  for (const j of res.jobs) {
    assert.equal(checkDestination(j, j.url), j.kind !== 'ashby')
    assert.equal(checkDestination(j, j.url.replace('https://', 'https://bad.test/')), false)
    assert.equal(checkDestination(j, j.url + '-other'), false)
  }
  const j = res.jobs.find((j) => j.kind === 'greenhouse')
  assert.ok(j.description.includes('Active license'))
  await assert.rejects(
    current(j, async () => ({ ...gh, id: j.key, title: 'Different' })),
    /changed/,
  )
})
test('No automatic affirmative, invented credentials or implied consent, even with a nearby identity field', () => {
  const a = sample(),
    j = a.jobs[0]
  const labels = [
    'Please confirm you have an independent clinical license in good standing',
    'Are you willing to relocate?',
    'Do you agree to our policy?',
    'License number',
    'LCSW state',
    'Supervisor email',
    'Have you read this?',
    'Do you need sponsorship?',
    'Malpractice insurance',
    'NPI',
    'Are you authorized to work?',
  ]
  const form = labels.map((label, i) => ({
    key: 'q:' + i,
    label,
    options: ['Yes', 'No'],
    type: 'select',
    required: true,
  }))
  form.push({ key: 'q:email', label: 'Email', options: [], required: true, type: 'text' })
  const r = plan(a, j, form)
  assert.equal(r.ask.length, labels.length)
  assert.deepEqual(
    r.fill.map((f) => f.value),
    [a.profile.email],
  )
  assert.throws(() => approval(r, {}))
  j.approval = approval(r, Object.fromEntries(form.map((f) => [f.key, 'No'])))
  assert.equal(plan(a, j, form).fill[0].value, 'No')
  assert.equal(plan(a, { ...j, version: jobVersion(a.jobs[1]) }, form).ask.length, labels.length)
  assert.equal(plan({ ...a, id: 'different' }, j, form).ask.length, labels.length)
  form[0].options = ['Yes', 'Not applicable']
  assert.equal(plan(a, j, form).ask.length, labels.length)
})
test('Preselected defaults and missing uploads are caught', () => {
  const a = sample(),
    j = a.jobs[0]
  const result = plan(a, j, [
    {
      key: 'q:pre',
      label: 'Send me marketing messages',
      options: ['Check'],
      type: 'toggle',
      populated: true,
    },
  ])
  assert.equal(result.issues.length, 2)
})
test('Normalization never follows third-party job URLs', () => {
  const job = normalize('lever', 'clinic', { id: 'a', text: 'LCSW', applyUrl: 'https://bad.test/upload' })
  assert.equal(job.url, 'https://jobs.lever.co/clinic/a/apply')
})
