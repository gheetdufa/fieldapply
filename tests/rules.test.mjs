import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resources } from '../lib/assets.mjs'
import { contains, list } from '../lib/catalog.mjs'
import { assess, newProfile, starterProfile } from '../lib/domain.mjs'
import { createEngine } from '../lib/engine.mjs'

const search = (more) => ({ ...newProfile('custom'), titles: 'Nurse', ...more })
const job = (more) => ({ title: 'Nurse', location: 'Boston, MA', description: 'Look after people.', ...more })

test('Rules: every search word is matched as typed, and one already saved can’t lock the app', (t) => {
  for (const word of ['Manager {2}', 'C++ (Senior)', '[a-z', 'a|b', '\\d', '$^', '{', '*?'])
    for (const field of ['titles', 'exclude'])
      assert.doesNotThrow(() => assess(search({ [field]: word }), job({ title: 'Store Manager 2' })), word)
  assert.equal(contains('Manager {2} nights', 'manager {2}'), true)
  assert.equal(contains('Manager 2', 'Manager {2}'), false)
  const dir = mkdtempSync(join(tmpdir(), 'fieldapply-rules-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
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
