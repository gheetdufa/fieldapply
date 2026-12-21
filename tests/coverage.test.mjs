import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newProfile, assess, refreshMatch } from '../lib/domain.mjs'
import {
  board,
  canonical,
  checkDestination,
  discover,
  importPosting,
  normalize,
  current,
} from '../lib/boards.mjs'
import { createEngine } from '../lib/engine.mjs'

test('Any profession is searchable and a wildcard never grants permission to apply', () => {
  const p = newProfile('general')
  const j = { title: 'Orchestral harpist', description: 'Perform in the orchestra.', location: 'Chicago' }
  assert.ok(assess(p, j).checks.length)
  assert.equal(assess({ ...p, titles: 'Harpist' }, j).checks.length, 0)
  assert.equal(assess({ ...p, exclude: 'harpist' }, j), null)
  assert.ok(assess(newProfile('design'), { ...j, title: 'Product Designer' }))
})
test('Manual URLs are stored without a network fetch or a route to submission', async () => {
  const fetcher = () => assert.fail('unexpected request')
  const item = await importPosting(
    { url: 'https://some.example/jobs/3?utm_source=mail', title: 'Curator' },
    fetcher,
  )
  assert.equal(item.url, 'https://some.example/jobs/3')
  assert.equal(item.manualOnly, true)
  assert.equal(checkDestination(item, item.url), false)
  assert.ok(refreshMatch({ profile: newProfile('clinical') }, item).blocked)
  for (const url of [
    'http://foo.test/',
    'javascript:alert(1)',
    'https://a:b@host.test/x',
    'file:///tmp/app',
    'https://job-boards.greenhouse.io/clinic',
  ]) {
    await assert.rejects(importPosting({ url, title: 'Test' }, fetcher))
  }
})
test('Imported postings are checked against their public board, deduped, and require review', async () => {
  const url = 'https://boards.greenhouse.io/clinic/jobs/15?src=feed'
  const job = await importPosting({ url }, async (uri) => {
    assert.equal(uri, 'https://boards-api.greenhouse.io/v1/boards/clinic/jobs/15?questions=true')
    return {
      id: 15,
      title: 'Designer',
      location: { name: 'Atlanta' },
      company_name: 'Example',
      content: 'Design projects.',
    }
  })
  assert.equal(job.url, 'https://job-boards.greenhouse.io/clinic/jobs/15')
  assert.ok(assess(newProfile('design'), job).checks.length)
  await assert.rejects(importPosting({ url }, async () => ({ id: 99 })))
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-import-'))
  try {
    const e = createEngine(dir, {
      importJob: async () => job,
      search: async () => ({ jobs: [], stats: [{ source: 'greenhouse:clinic' }] }),
    })
    const { id } = e.view()
    const add = () => e.action({ id, op: 'import', url })
    assert.equal((await add()).duplicate, false)
    assert.equal((await add()).duplicate, true)
    await e.action({ id, op: 'refresh' })
    assert.equal(e.view().jobs.length, 1)
    assert.ok(e.view().jobs[0].saved)
    assert.equal(e.view().jobs[0].status, 'qualify')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('Recruitee slug, tenant and branded destination stay bound through revalidation', async () => {
  const stub = async () => ({
    offers: [
      {
        slug: 'studio-assistant',
        title: 'Studio Assistant',
        company_name: 'Art Co',
        locations: [{ city: 'Paris', country: 'France' }],
        remote: true,
        description: 'Design projects.',
      },
    ],
  })
  const job = await importPosting({ url: 'https://artco.recruitee.com/o/studio-assistant' }, stub)
  assert.equal(job.mode, 'Remote')
  assert.equal(job.location, 'Paris, France')
  assert.equal(checkDestination(job, job.url), true)
  assert.equal(checkDestination(job, 'https://other.recruitee.com/o/studio-assistant/c/new'), false)
  assert.equal(canonical('recruitee', 'jobs', 'assistant'), 'https://careers.tellent.com/o/assistant/c/new')
  await current(job, stub)
  await assert.rejects(
    current(job, async () => ({ offers: [] })),
    /closed/,
  )
  assert.throws(() => board('https://foo.recruitee.com.evil.com/path'))
})
test('SmartRecruiters rotates public pages and leaves the portal for the applicant', async () => {
  const p = { ...newProfile('general'), boards: 'smartrecruiters:Clinic' }
  const result = await discover(p, {}, async () => ({
    totalFound: 2,
    content: [
      {
        id: '1',
        name: 'Office Manager',
        location: { fullLocation: 'Boston, MA' },
        company: { name: 'Clinic' },
      },
    ],
  }))
  assert.equal(result.offsets['smartrecruiters:Clinic'], 1)
  assert.equal(result.jobs[0].manualOnly, true)
  assert.equal(checkDestination(result.jobs[0], result.jobs[0].url), false)
})

test('quick search adds relevant boards without inventing applicant details or arming', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-first-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let profile
  const engine = createEngine(dir, {
    search: async (p) => {
      profile = p
      return { jobs: [], stats: [] }
    },
  })
  const { id, version, fresh } = engine.view()
  assert.equal(fresh, true)
  const body = { id, version, op: 'startSearch', field: 'general', titles: 'LCSW' }
  await engine.action(body)
  assert.equal(profile.field, 'general')
  assert.match(profile.boards, /blackbirdhealth/)
  assert.equal(profile.locations, '')
  assert.equal(profile.workMode, 'Any')
  assert.deepEqual(profile.credentials, [])
  assert.equal(engine.view().armed, '')
  assert.equal(engine.view().fresh, false)
  assert.ok(
    assess(profile, { title: 'LCSW', location: 'New York', description: 'Work on site' }).checks.length,
  )
  assert.ok(
    assess(
      { ...profile, titles: '*,Harpist' },
      { title: 'Harpist', location: 'Atlanta', description: 'Orchestra' },
    ).checks.length,
  )
  await assert.rejects(engine.action(body), /Reload/)
  assert.equal(createEngine(dir).view().id, id)
})
