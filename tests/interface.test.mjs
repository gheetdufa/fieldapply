import test from 'node:test'
import assert from 'node:assert/strict'
import { board } from '../lib/boards.mjs'
import { missing, newProfile, presets } from '../lib/domain.mjs'
import { employer, place, readBoard, tile } from '../public/employers.js'
import { nextStep, setupSteps } from '../public/next.js'
import { address, parse } from '../public/route.js'
import { groups, inGroup, meaning, merge, statuses } from '../public/status.js'
import { ago, dayLabel, stamp } from '../public/time.js'

const now = new Date(2026, 5, 17, 15, 0)
const back = (days, hours = 0) => new Date(2026, 5, 17 - days, 15 - hours, 0).toISOString()

test('Interface dates stay unambiguous after a week and tolerate missing values', () => {
  assert.equal(dayLabel(back(0), now), 'Today')
  assert.equal(dayLabel(back(1), now), 'Yesterday')
  assert.equal(dayLabel(back(3), now), 'Sunday')
  assert.match(dayLabel(back(8), now), /9/)
  assert.match(dayLabel(back(400), now), /2025/)
  assert.equal(ago(back(0, 2), now), '2 hr ago')
  assert.equal(ago(back(1), now), 'yesterday')
  assert.equal(ago(back(5), now), '5 days ago')
  assert.equal(ago(back(21), now), '3 weeks ago')
  for (const empty of ['', null, undefined, 'not a date']) {
    assert.equal(ago(empty, now), '')
    assert.equal(stamp(empty), '')
  }
})

test('Interface explains every status a job can reach', () => {
  for (const key of Object.keys(statuses)) if (key !== 'saved') assert.ok(meaning[key], key)
  assert.equal(inGroup({ status: 'skipped' }, 'all'), false)
  assert.equal(inGroup({ status: 'external' }, 'complete'), true)
})

test('Interface names employers and never repeats the workplace', () => {
  assert.equal(place({ location: 'Remote - United States', mode: 'Remote' }), 'Remote - United States')
  assert.equal(place({ location: 'Austin, TX', mode: 'Hybrid' }), 'Austin, TX · Hybrid')
  assert.equal(place({ location: '', mode: '' }), '')
  assert.deepEqual(employer('greenhouse:doordashusa'), { name: 'DoorDash', platform: 'Greenhouse' })
  assert.deepEqual(employer('lever:acme-tools'), { name: 'Acme Tools', platform: 'Lever' })
  assert.deepEqual(tile('Figma'), tile('Figma'))
  assert.equal(tile('').letter, '?')
})

test('Interface puts every job in exactly one group and keeps manual-only boards out of Needs you', () => {
  for (const status of Object.keys(statuses).filter((key) => key !== 'saved'))
    for (const manualOnly of [true, false]) {
      const found = Object.keys(groups).filter((k) => inGroup({ status, manualOnly }, k))
      assert.equal(found.length, 1, status)
    }
  assert.equal(inGroup({ status: 'manual', manualOnly: true }, 'attention'), false)
  assert.equal(inGroup({ status: 'manual', manualOnly: false }, 'attention'), true)
  assert.equal(inGroup({ status: 'qualify' }, 'attention'), false)
})

test('Interface suggests one next step and asks for the profile before any answers', () => {
  const view = (statuses, extra = {}) => ({
    id: 'a',
    armed: '',
    missing: [],
    profile: { licenseRequired: false },
    jobs: statuses.map((status) => ({ status })),
    ...extra,
  })
  const incomplete = view(['questions'], { missing: ['name, email and phone', 'a PDF résumé'] })
  assert.equal(nextStep(incomplete).key, 'about')
  assert.deepEqual(
    setupSteps(incomplete).map((s) => s.done),
    [true, false, false],
  )
  assert.equal(nextStep(view(['new', 'ready', 'questions', 'uncertain'])).title, '2 jobs need you')
  assert.equal(nextStep(view(['questions'])).title, '1 job needs you')
  assert.equal(nextStep(view(['new', 'ready'])).act, 'enable')
  assert.equal(nextStep(view(['new', 'ready'], { armed: 'a' })).act, 'review')
  assert.equal(nextStep(view(['submitted'])).act, undefined)
})
test('Interface setup steps recognize everything the server can report missing', () => {
  for (const field of ['clinical', 'custom']) {
    const profile = newProfile(field)
    const state = { missing: missing(profile, null), profile }
    assert.ok(state.missing.length)
    const open = setupSteps(state).filter((s) => !s.done).length
    assert.equal(open, 3, field)
  }
  assert.ok(setupSteps({ missing: [], profile: newProfile('clinical') }).every((s) => s.done))
})
test('Interface addresses round trip and fall back to the job list', () => {
  for (const tab of ['inbox', 'profile', 'history'])
    for (const id of ['first', 'demo', 'a b&c'])
      assert.deepEqual(parse(address({ id, tab, first: 'first' })), { tab, id: id === 'first' ? '' : id })
  assert.deepEqual(parse(''), { tab: 'inbox', id: '' })
  assert.deepEqual(parse('#/nonsense?x=1'), { tab: 'inbox', id: '' })
})
test('Interface turns pasted board links into addresses the server accepts', () => {
  for (const [typed, saved] of [
    ['https://boards.greenhouse.io/figma/jobs/123?gh_src=x', 'greenhouse:figma'],
    ['jobs.lever.co/palantir', 'lever:palantir'],
    ['https://jobs.ashbyhq.com/ramp', 'ashby:ramp'],
    ['https://channable.recruitee.com/', 'recruitee:channable'],
    ['Greenhouse:stripe', 'greenhouse:stripe'],
  ]) {
    assert.equal(readBoard(typed), saved)
    assert.doesNotThrow(() => board(readBoard(typed)))
  }
  for (const bad of [
    '',
    'figma',
    'https://example.com/jobs',
    'boards.greenhouse.io',
    'https://greenhouse.io.evil.test/x',
    'constructor:x',
  ])
    assert.throws(() => readBoard(bad), /supported job board/)
  for (const preset of Object.values(presets))
    for (const line of preset.boards.split('\n').filter(Boolean)) assert.equal(readBoard(line), line)
})
test('Interface history joins a result to its own attempt and keeps an interrupted one', () => {
  const sent = [{ label: 'Email', value: 'a@example.invalid' }]
  const merged = merge([
    { id: 'a', status: 'submitted' },
    { id: 'a', status: 'submitting', attempt: true, fields: sent },
    { id: 'b', status: 'ready' },
    { id: 'c', status: 'submitting', attempt: true, fields: sent },
  ])
  assert.deepEqual(
    merged.map((e) => [e.id, e.status, !!e.fields]),
    [
      ['a', 'submitted', true],
      ['b', 'ready', false],
      ['c', 'submitting', true],
    ],
  )
})
