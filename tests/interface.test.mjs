import test from 'node:test'
import assert from 'node:assert/strict'
import { attention, inGroup, meaning, statuses } from '../public/status.js'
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
  assert.ok(attention.every((key) => key in statuses))
  assert.equal(inGroup({ status: 'skipped' }, 'all'), false)
  assert.equal(inGroup({ status: 'external' }, 'complete'), true)
})
