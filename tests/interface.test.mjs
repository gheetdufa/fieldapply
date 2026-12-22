import test from 'node:test'
import assert from 'node:assert/strict'
import { employer, place, tile } from '../public/employers.js'
import { groups, inGroup, meaning, statuses } from '../public/status.js'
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
