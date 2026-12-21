import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { approval } from './answers.mjs'
import { sample } from './sample.mjs'
import { processForm } from './browser.mjs'
import { board, discover, importPosting } from './boards.mjs'
import {
  presets,
  newProfile,
  profileVersion,
  hash,
  refreshMatch,
  terminal,
  today,
  missing,
  sanitizeProfile,
  list,
  clean,
} from './domain.mjs'

const stamp = () => new Date().toISOString()
const scope = (a, j) => hash([profileVersion(a), j.version])
const fit = (a, j) => {
  const m = refreshMatch(a, j)
  if (j.qualified === scope(a, j)) m.checks = []
  return m
}
const count = (a) => a.history.filter((event) => event.day === today() && event.attempt).length
function clear(j) {
  delete j.review
  delete j.approval
  delete j.qualified
  j.status = 'new'
  j.note = ''
}
function blank(label, field = 'general') {
  return {
    id: randomUUID(),
    label,
    profile: newProfile(field),
    jobs: [],
    resume: null,
    stats: [],
    history: [],
  }
}
export function createEngine(
  dir,
  { offline = false, driver = processForm, search = discover, importJob = importPosting, onPost } = {},
) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'profiles.json')
  let data,
    created = false
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    created = true
    data = { profiles: [blank('My search')] }
  }
  let demo = sample(),
    armed = '',
    busy = '',
    progress = '',
    epoch = 0,
    sequence = 0
  const revision = () => [sequence, epoch, busy, progress].join('|')
  const persist = () => {
    writeFileSync(path + '.tmp', JSON.stringify(data), { mode: 0o600, flush: true })
    renameSync(path + '.tmp', path)
  }
  function save(a) {
    sequence++
    if (a !== demo) persist()
  }
  let recovered = false
  for (const a of data.profiles)
    for (const j of a.jobs) {
      if (j.status === 'submitting') {
        j.status = 'uncertain'
        j.note = 'Interrupted during submission. Verify with the employer. No automatic retry.'
        recovered = true
      }
    }
  if (created || recovered) persist()
  function find(id) {
    const a = id === 'demo' ? demo : data.profiles.find((p) => p.id === id)
    if (!a) throw Error('Select a profile.')
    return a
  }
  function getJob(a, id) {
    const j = a.jobs.find((x) => x.id === id)
    if (!j) throw Error('No such job in this profile.')
    return j
  }
  function event(a, j, status, detail = {}) {
    a.history.unshift({
      time: stamp(),
      day: today(),
      id: j.id,
      title: j.title,
      company: j.company,
      status,
      ...detail,
    })
  }
  function pause() {
    armed = ''
    epoch++
  }
  function view(id) {
    const a = find(id || data.profiles[0].id)
    const jobs = a.jobs
      .map((j) => {
        const m = fit(a, j)
        const status = terminal.has(j.status)
          ? j.status
          : j.manualOnly
            ? 'manual'
            : m.blocked
              ? 'blocked'
              : ['new', 'ready'].includes(j.status) && m.checks.length
                ? 'qualify'
                : j.status
        return {
          id: j.id,
          title: j.title,
          company: j.company,
          location: j.location,
          mode: m.mode,
          kind: j.kind,
          saved: !!j.saved,
          manualOnly: !!j.manualOnly,
          status,
          note: j.note,
          date: j.date,
          score: m.score,
          reason: m.match,
          questions: j.review?.ask?.length || 0,
        }
      })
      .filter((j) => j.saved || j.score >= 0 || terminal.has(j.status))
      .sort(
        (a, b) =>
          Number(b.saved) - Number(a.saved) ||
          b.score - a.score ||
          String(b.date).localeCompare(String(a.date)),
      )
    return {
      id: a.id,
      profiles: data.profiles.map(({ id, label }) => ({ id, label })),
      label: a.label,
      fresh: !a.resume && !a.refreshed && !a.jobs.length && hash(a.profile) === hash(newProfile('general')),
      profile: a.profile,
      resume: a.resume?.name || '',
      missing: missing(a.profile, a.resume),
      jobs,
      stats: a.stats,
      refreshed: a.refreshed,
      history: a.history.slice(0, 250),
      armed,
      revision: revision(),
      progress,
      busy,
      attempts: count(a),
      offline,
    }
  }
  async function refresh(a) {
    if (a === demo || offline) throw Error('External discovery disabled here.')
    progress = 'Checking employer boards…'
    const result = await search(a.profile, a.offsets)
    a.stats = result.stats
    a.offsets = result.offsets
    a.refreshed = stamp()
    const old = new Map(a.jobs.map((j) => [j.id, j]))
    const full = new Set(
      result.stats
        .filter((s) => !s.error && !/^(lever|smartrecruiters):/.test(s.source))
        .map((s) => s.source.toLowerCase()),
    )
    const fresh = new Set(result.jobs.map((j) => j.id))
    a.jobs = a.jobs.filter(
      (j) =>
        j.imported ||
        j.saved ||
        terminal.has(j.status) ||
        !full.has(j.kind + ':' + j.slug.toLowerCase()) ||
        fresh.has(j.id),
    )
    for (const item of result.jobs) {
      const j = old.get(item.id)
      if (!j) a.jobs.push({ ...item, status: 'new' })
      else if (!terminal.has(j.status) && j.version !== item.version) {
        Object.assign(j, item)
        clear(j)
      }
    }
    save(a)
  }
  async function handle(a, j, send, pass) {
    if (terminal.has(j.status)) throw Error('This job is closed to automation.')
    const m = fit(a, j)
    if (m.blocked) throw Error(m.blocked)
    const ok = () =>
      pass === epoch &&
      (!send ||
        ((a === demo || (!offline && armed === a.id)) &&
          !missing(a.profile, a.resume).length &&
          count(a) < a.profile.daily &&
          !fit(a, j).blocked &&
          !fit(a, j).checks.length))
    if (!ok()) throw Error('Review qualifications, profile, automation status and daily limit.')
    progress = (send ? 'Processing ' : 'Checking ') + j.company + ' · ' + j.title
    let started = false,
      outcome
    try {
      outcome = await driver(a, j, {
        offline,
        send,
        check: ok,
        onPost,
        begin(fields) {
          if (started || !send || !ok() || terminal.has(j.status)) throw Error('Submission stopped.')
          j.status = 'submitting'
          event(a, j, 'submitting', { attempt: true, fields, resume: a.resume.sha })
          save(a)
          started = true
        },
      })
    } catch (err) {
      outcome = started
        ? { status: 'uncertain', note: 'Check the employer portal before any further action.' }
        : { status: 'manual', note: err.message.slice(0, 250) }
    }
    if (!started && pass !== epoch) return
    if (started && !['submitted', 'uncertain'].includes(outcome.status))
      outcome = { status: 'uncertain', note: 'Check your email before taking further action.' }
    if (!started && j.review && outcome.review && j.review.signature !== outcome.review.signature) {
      delete j.qualified
      delete j.approval
      outcome.status = 'questions'
      outcome.note = 'Form changed. Please review it again.'
    }
    j.review = outcome.review
    j.status = outcome.status
    j.note = outcome.note || ''
    event(a, j, j.status, { note: j.note })
    save(a)
  }
  async function cycle(a, pass, withRefresh = false) {
    if (withRefresh) await refresh(a)
    const items = a.jobs
      .filter((j) => ['new', 'ready'].includes(j.status))
      .map((j) => ({ j, m: fit(a, j) }))
      .filter(({ m }) => !m.blocked && !m.checks.length)
      .sort(
        (x, y) => Number(y.j.status === 'ready') - Number(x.j.status === 'ready') || y.m.score - x.m.score,
      )
    for (const { j } of items.slice(0, 12)) {
      if (pass !== epoch || count(a) >= a.profile.daily || missing(a.profile, a.resume).length) break
      await handle(a, j, true, pass)
    }
  }
  function task(a, fn) {
    if (busy) throw Error('A check is in progress. Please wait for it to finish.')
    busy = a.id
    const pass = epoch
    return Promise.resolve()
      .then(() => fn(pass))
      .finally(() => {
        busy = ''
        progress = ''
      })
  }
  async function action(body) {
    const { op, id, jobId } = body
    if (op === 'pause') {
      pause()
      return {}
    }
    if (op === 'reset' && !busy) {
      demo = sample()
      sequence++
      return { id: 'demo' }
    }
    if (op === 'create' && !busy) {
      const label = clean(body.label).slice(0, 60)
      if (!label) throw Error('Name this profile.')
      const a = blank(label)
      data.profiles.push(a)
      save(a)
      return { id: a.id }
    }
    const a = find(id)
    const j = jobId ? getJob(a, jobId) : null
    if (op === 'detail') return { ...j, fit: fit(a, j), token: scope(a, j) }
    if (busy) throw Error('A run is in progress. Try again when it finishes.')
    if (op === 'startSearch') {
      if (
        a === demo ||
        offline ||
        armed ||
        body.version !== profileVersion(a) ||
        !view(a.id).fresh ||
        !Object.hasOwn(presets, body.field)
      )
        throw Error('Reload or use Profile & search to change your search.')
      const p = newProfile(body.field)
      if (clean(body.titles)) p.titles = body.titles
      p.locations = body.locations || ''
      if (!list(p.boards).length) throw Error('Choose your employer boards in Profile & search.')
      a.profile = sanitizeProfile(p)
      save(a)
      return task(a, () => refresh(a))
    }
    if (op === 'save') {
      if (a === demo) throw Error('The practice profile is read only.')
      const p = sanitizeProfile(body.profile)
      list(p.boards).forEach(board)
      if (list(p.boards).length > 30) throw Error('Use at most 30 employer boards.')
      let pdf = a.resume
      if (body.removeResume) pdf = null
      if (body.resume) {
        const bytes = Buffer.from(body.resume.data, 'base64')
        if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || bytes.length > 5 * 1024 * 1024)
          throw Error('Choose a valid PDF, up to 5 MB.')
        pdf = {
          name: clean(body.resume.name).slice(0, 180),
          sha: hash(body.resume.data),
          data: bytes.toString('base64'),
        }
      }
      if (armed === a.id) pause()
      const before = profileVersion(a)
      const sourcesChanged = a.profile.boards !== p.boards
      a.profile = p
      a.resume = pdf
      a.label = clean(body.label).slice(0, 60) || a.label
      if (before !== profileVersion(a)) {
        if (sourcesChanged) {
          a.jobs = a.jobs.filter((j) => j.imported || j.saved || terminal.has(j.status))
          for (const j of a.jobs) if (j.saved) j.imported = true
          a.stats = []
          a.offsets = {}
          a.refreshed = null
        }
        for (const j of a.jobs) if (!terminal.has(j.status)) clear(j)
      }
      save(a)
      return {}
    }
    if (op === 'import') {
      if (a === demo || offline) throw Error('Import is disabled in practice mode.')
      if (armed) throw Error('Pause automation before importing jobs.')
      return task(a, async () => {
        const item = await importJob(body)
        const existing = a.jobs.find((j) => j.id === item.id)
        if (existing) return { jobId: item.id, duplicate: true }
        const added = { ...item, status: item.manualOnly ? 'manual' : 'new', saved: true }
        a.jobs.push(added)
        event(a, added, 'saved')
        save(a)
        return { jobId: item.id, duplicate: false }
      })
    }
    if (op === 'refresh') return task(a, () => refresh(a))
    if (op === 'run') {
      if (a !== demo && armed !== a.id) throw Error('Turn on automatic applications first.')
      return task(a, (pass) => cycle(a, pass))
    }
    if (op === 'arm') {
      if (
        offline ||
        a === demo ||
        body.confirm !== 'APPLY' ||
        missing(a.profile, a.resume).length ||
        body.version !== profileVersion(a)
      )
        throw Error('Check setup and confirm automatic applications.')
      if (armed && armed !== a.id) throw Error('Pause the other profile first.')
      armed = a.id
      epoch++
      try {
        return await task(a, (pass) => cycle(a, pass, true))
      } catch (error) {
        pause()
        throw error
      }
    }
    if (!j) throw Error('Choose a job.')
    if (body.token !== scope(a, j)) throw Error('Profile or job changed. Please reload and review it.')
    if (op === 'bookmark') {
      j.saved = body.saved === true
      save(a)
      return { saved: j.saved }
    }
    if (op === 'external' && !['submitted', 'submitting', 'external'].includes(j.status)) {
      j.status = 'external'
      j.note = 'Marked as applied by you.'
      event(a, j, j.status)
      save(a)
      return {}
    }
    if (op === 'restore' && j.status === 'skipped') {
      clear(j)
      save(a)
      return {}
    }
    if (terminal.has(j.status)) throw Error('This application is locked against duplicate submissions.')
    if (op === 'skip') {
      j.status = 'skipped'
      event(a, j, 'skipped')
      save(a)
      return {}
    }
    if (j.manualOnly) throw Error('This portal needs a manual application.')
    if (op === 'inspect') {
      if (offline && a !== demo) throw Error('Test mode.')
      return task(a, (pass) => handle(a, j, false, pass))
    }
    if (op === 'approve') {
      if (fit(a, j).blocked) throw Error(fit(a, j).blocked)
      if (!j.review || body.signature !== j.review.signature || !body.confirm)
        throw Error('Review the current questions before approving.')
      if (j.review.ask.length) j.approval = approval(j.review, body.values)
      j.qualified = scope(a, j)
      j.status = 'ready'
      j.note = 'Approved for this posting.'
      event(a, j, 'ready')
      save(a)
      if (armed === a.id && count(a) < a.profile.daily) return task(a, (pass) => handle(a, j, true, pass))
      return {}
    }
    throw Error('Unknown operation.')
  }
  async function tick() {
    if (!armed || busy) return
    const a = find(armed)
    if (missing(a.profile, a.resume).length) {
      pause()
      return
    }
    await task(a, (pass) => cycle(a, pass, !a.refreshed || Date.now() - Date.parse(a.refreshed) > 3600000))
  }
  return {
    action,
    revision,
    view: (id) => {
      const v = view(id)
      return { ...v, version: profileVersion(find(v.id)) }
    },
    tick,
    pause,
  }
}
