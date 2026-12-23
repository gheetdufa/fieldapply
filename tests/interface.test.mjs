import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { board } from '../lib/boards.mjs'
import { missing, newProfile, presets } from '../lib/domain.mjs'
import { employer, place, readBoard, tile } from '../public/employers.js'
import { esc, readable } from '../public/html.js'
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
  const clinical = view(['blocked', 'blocked'], {
    missing: ['name, email and phone', 'a current license'],
    profile: { licenseRequired: true },
  })
  assert.equal(nextStep(clinical).key, 'licenses')
  assert.equal(nextStep(clinical).title, '2 jobs are waiting for your license')
  assert.match(nextStep(view([], { stats: [{ error: 'x' }] })).title, /could be reached/)
  assert.match(nextStep(view(['submitted'], { stale: true })).title, /search changed/)
  const spent = view(['ready'], {
    armed: 'a',
    attempts: 3,
    profile: { daily: 3 },
  })
  assert.equal(nextStep(spent).title, 'Done for today')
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
test('Interface shows double-encoded board text as words and still escapes it', () => {
  assert.equal(readable('New Jersey &amp; Maryland&#8217;s'), 'New Jersey & Maryland\u2019s')
  assert.equal(readable('R&D &nosuch; 5 < 6'), 'R&D &nosuch; 5 < 6')
  assert.equal(esc(readable('&lt;img onerror=x&gt;')), '&lt;img onerror=x&gt;')
  assert.equal(readable(null), '')
  assert.equal(esc('No\u202e no'), 'No no')
})

test('Interface colors keep at least 4.5 to 1 contrast in light and dark', () => {
  const css = readFileSync(new URL('../public/theme.css', import.meta.url), 'utf8')
  const read = (text) =>
    Object.fromEntries([...text.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]))
  const [light, dark] = css.split('@media (prefers-color-scheme: dark)').map(read)
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
    return (high + 0.05) / (low + 0.05)
  }
  const pairs = [
    'ink bg',
    'ink surface',
    'ink sunken',
    'dim bg',
    'dim surface',
    'dim sunken',
    'link surface',
    'link bg',
  ]
    .concat([
      'link brand-soft',
      'on-brand brand',
      'sun-ink sun-soft',
      'ok ok-soft',
      'bad surface',
      'bad bad-soft',
    ])
    .map((pair) => pair.split(' '))
  for (const [name, theme] of Object.entries({ light, dark: { ...light, ...dark } }))
    for (const [text, back] of pairs) {
      const ratio = contrast(theme[text], theme[back])
      assert.ok(ratio >= 4.5, `${name}: ${text} on ${back} is ${ratio.toFixed(2)}`)
    }
})
