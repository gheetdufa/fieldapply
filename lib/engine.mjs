import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { approval } from './answers.mjs'
import { sample } from './sample.mjs'
import { processForm } from './browser.mjs'
import { board, discover, importPosting, offsite } from './boards.mjs'
import {
  presets,
  starterProfile,
  newProfile,
  profileVersion,
  licenseIssue,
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
const assessed = (a, j) => {
  const m = refreshMatch(a, j)
  if (j.qualified === scope(a, j)) m.checks = []
  return m
}
// Changes when a search would look for something else than the last one did.
const wanted = ({ titles, exclude, locations, workMode, boards }) =>
  hash([titles, exclude, locations, workMode, boards])
const count = (a) => a.history.filter((event) => event.day === today() && event.attempt).length
const closedBy = {
  submitted: 'This application was already sent.',
  submitting: 'This application is being sent right now.',
  uncertain: 'This one may already have been sent. Check with the employer first.',
  external: 'You already marked this one as applied.',
  skipped: 'This job was skipped. Restore it first.',
}
const reached = new Set(['submitting', 'submitted', 'uncertain', 'external'])
const approved = (a, j) => j.qualified === scope(a, j)
// Failures that say nothing about the job itself: a board that is down for a moment,
// or a missing local browser. The job keeps its place, its review and its approval.
const passing = new Set(['unreachable', 'setup'])
function clear(j) {
  delete j.review
  delete j.approval
  delete j.qualified
  delete j.asks
  delete j.lapsed
  delete j.before
  j.status = 'new'
  j.note = ''
}
// Saving a profile clears reviews itself. A license can also run out in the meantime, which
// changes what a posting still needs, so those jobs start over with the reason beside them.
function lapse(a) {
  const now = profileVersion(a)
  const old = a.jobs.filter((j) => !terminal.has(j.status) && j.review?.profile && j.review.profile !== now)
  for (const j of old) {
    clear(j)
    j.note = 'A license on your profile ran out since you checked this form. Check it again.'
    // It waited for the person before, so auto-apply doesn't pick it up as a new match.
    j.lapsed = true
  }
  return old.length > 0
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
      if (offsite.has(j.kind)) j.manualOnly = true
      if (j.status === 'submitting') {
        j.status = 'uncertain'
        j.note = 'FieldApply stopped while this was being sent. Check with the employer. It is not retried.'
        event(a, j, 'uncertain', { note: j.note })
        recovered = true
      }
    }
  if (created || recovered) persist()
  function find(id) {
    const a = id === 'demo' ? demo : data.profiles.find((p) => p.id === id)
    if (!a) throw Error('Select a profile.')
    return a
  }
  // One person can keep several searches. The same posting is only ever sent once for them.
  function fit(a, j) {
    const m = assessed(a, j)
    const email = a.profile.email?.trim().toLowerCase()
    const other =
      email &&
      a !== demo &&
      !reached.has(j.status) &&
      data.profiles.find(
        (p) =>
          p !== a &&
          p.profile.email?.trim().toLowerCase() === email &&
          p.jobs.some((x) => x.id === j.id && reached.has(x.status)),
      )
    if (other) m.blocked = `You already applied to this from your “${other.label}” profile.`
    return m
  }
  function getJob(a, id) {
    const j = a.jobs.find((x) => x.id === id)
    if (!j) throw Error('This job is no longer on your list.')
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
    const acted = new Map()
    for (const e of a.history)
      if ((e.attempt || e.status === 'external') && !acted.has(e.id)) acted.set(e.id, e.time)
    const jobs = a.jobs
      .map((j) => {
        const m = fit(a, j)
        // Ready means the person approved it. A form that was only read is not that.
        const own = j.status === 'ready' && !approved(a, j) ? 'new' : j.status
        const status = terminal.has(own)
          ? own
          : j.manualOnly
            ? 'manual'
            : m.blocked
              ? 'blocked'
              : own === 'closed'
                ? own
                : ['new', 'ready'].includes(own) && m.checks.length
                  ? 'qualify'
                  : own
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
          checked: !!j.review,
          approved: approved(a, j),
          acted: reached.has(j.status) ? acted.get(j.id) : undefined,
        }
      })
      .filter((j) => j.saved || j.score >= 0 || terminal.has(j.status))
      .sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)))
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
      // Applications are never cut off. Only older checks and approvals are left out.
      history: a.history.filter((e, i) => i < 250 || e.attempt || reached.has(e.status)),
      // Why a saved license doesn't count, in the order they are listed.
      licenses: a.profile.credentials.map((c) => licenseIssue(a.profile, c)),
      stale: !!a.refreshed && !!a.searched && a.searched !== wanted(a.profile),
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
    a.searched = wanted(a.profile)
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
    const held = approved(a, j)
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
      if (!started && passing.has(err.code)) {
        j.note = err.message.slice(0, 250)
        save(a)
        throw err
      }
      outcome = started
        ? {
            status: 'uncertain',
            note: 'Check the employer portal before any further action.',
          }
        : {
            status: err.code === 'closed' ? 'closed' : 'manual',
            note: err.message.slice(0, 250),
          }
    }
    if (!started && pass !== epoch) {
      if (send) return
      throw Error('Stopped because auto-apply was paused or changed. Check the form again.')
    }
    if (started && !['submitted', 'uncertain'].includes(outcome.status))
      outcome = { status: 'uncertain', note: 'Check your email before taking further action.' }
    if (!started && j.review && outcome.review && j.review.signature !== outcome.review.signature) {
      delete j.qualified
      delete j.approval
      outcome.status = 'questions'
      outcome.note = 'The form changed, so your earlier approval no longer fits. Please review it again.'
    }
    // Reading a form is not an approval. Only the person can give that.
    if (!send && outcome.status === 'ready' && !held) outcome.status = 'new'
    if (!send) delete j.lapsed
    j.review = outcome.review
    j.asks = outcome.asks
    j.status = outcome.status
    j.note = outcome.note || ''
    event(a, j, j.status, { note: j.note })
    save(a)
  }
  async function cycle(a, pass, withRefresh = false) {
    if (withRefresh) await refresh(a)
    if (a !== demo && lapse(a)) save(a)
    const items = a.jobs
      .filter((j) => ['new', 'ready'].includes(j.status) && !j.lapsed)
      .map((j) => ({
        j,
        m: fit(a, j),
        held: j.status === 'ready' && approved(a, j),
      }))
      .filter(({ m }) => !m.blocked && !m.checks.length)
      .sort((x, y) => Number(y.held) - Number(x.held) || y.m.score - x.m.score)
    let failures = 0
    for (const { j } of items.slice(0, 12)) {
      if (pass !== epoch || count(a) >= a.profile.daily || missing(a.profile, a.resume).length) break
      try {
        await handle(a, j, true, pass)
        failures = 0
      } catch (error) {
        if (error.code === 'setup') throw error
        if (error.code !== 'unreachable') throw error
        // Employers that are down are tried again on the next pass. Several in a row
        // usually means this computer is offline.
        if (++failures === 3) break
      }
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
    if (!busy && a !== demo && lapse(a)) save(a)
    const j = jobId ? getJob(a, jobId) : null
    if (op === 'detail') return { ...j, fit: fit(a, j), token: scope(a, j) }
    // Keeping a bookmark touches nothing a running check depends on.
    if (busy && op !== 'bookmark')
      throw Error('FieldApply is still working on something else. Try again when it finishes.')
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
      const p = starterProfile(body.field, body.titles, body.locations)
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
          throw Object.assign(Error('That file isn’t a valid PDF. Export it again, up to 5 MB.'), {
            field: 'pdf',
          })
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
          // Only what came from an employer that was taken off the list goes away.
          const kept = new Set(
            list(p.boards).map((line) => {
              const { kind, slug } = board(line)
              return (kind + ':' + slug).toLowerCase()
            }),
          )
          const from = (j) => kept.has((j.kind + ':' + j.slug).toLowerCase())
          a.jobs = a.jobs.filter((j) => j.imported || j.saved || terminal.has(j.status) || from(j))
          for (const j of a.jobs) if (j.saved && !from(j)) j.imported = true
          a.stats = a.stats.filter((s) => kept.has(s.source.toLowerCase()))
          a.offsets = Object.fromEntries(
            Object.entries(a.offsets || {}).filter(([source]) => kept.has(source.toLowerCase())),
          )
          if (!a.stats.length) a.refreshed = null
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
        if (existing) {
          existing.saved = true
          existing.imported = true
          // Details typed for another site can be corrected by adding the link again.
          if (existing.kind === 'manual' && !terminal.has(existing.status))
            for (const k of ['title', 'company', 'location', 'version']) if (item[k]) existing[k] = item[k]
          save(a)
          return { jobId: item.id, duplicate: true }
        }
        const added = {
          ...item,
          status: item.manualOnly ? 'manual' : 'new',
          saved: true,
        }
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
      if (body.version && body.version !== profileVersion(a))
        throw Error(
          'This profile changed after you opened that window. Look over its details, then turn it on again.',
        )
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
    if (body.token !== scope(a, j))
      throw Error(
        'Your profile or this posting changed in the meantime. Open the job again to see it as it is now.',
      )
    if (op === 'bookmark') {
      j.saved = body.saved === true
      save(a)
      return { saved: j.saved }
    }
    // Both can be taken back, so remember where the job was.
    const decide = (status, note) => {
      j.before = { status: j.status, note: j.note, scope: scope(a, j) }
      j.status = status
      j.note = note
      event(a, j, status)
      save(a)
      return {}
    }
    if (op === 'external' && !['submitted', 'submitting', 'external'].includes(j.status))
      return decide('external', 'Marked as applied by you.')
    if (op === 'restore' && ['skipped', 'external'].includes(j.status)) {
      const { before } = j
      // An unclear send stays locked. Anything else returns as it was, unless the
      // profile or posting changed since, which voids the earlier review.
      if (before && (before.scope === scope(a, j) || before.status === 'uncertain')) {
        j.status = before.status
        j.note = before.note
        delete j.before
      } else clear(j)
      // Once the send button may have been pressed, a job never returns to the queue.
      if (a.history.some((x) => x.id === j.id && x.attempt)) {
        j.status = 'uncertain'
        j.note ||= 'This may already have been sent. Check with the employer.'
      }
      event(a, j, 'restored')
      save(a)
      return {}
    }
    // Already back on the list, for example because another window did it first.
    if (op === 'restore' && !terminal.has(j.status)) return {}
    if (op === 'unsent' && j.status === 'uncertain') {
      // The person checked and it never arrived. They apply themselves, it is not sent again.
      j.before = { status: 'uncertain', note: j.note }
      j.status = 'skipped'
      j.note = 'You checked, and this one never arrived. Apply on the employer’s site if you still want it.'
      event(a, j, 'unsent')
      save(a)
      return {}
    }
    if (terminal.has(j.status)) throw Error(closedBy[j.status])
    if (op === 'skip') return decide('skipped', '')
    if (j.manualOnly) throw Error('This portal needs a manual application.')
    if (op === 'inspect') {
      if (offline && a !== demo) throw Error('Test mode.')
      return task(a, (pass) => handle(a, j, false, pass))
    }
    if (op === 'approve') {
      if (fit(a, j).blocked) throw Error(fit(a, j).blocked)
      // Approving sends at once while auto-apply is on. If that changed in another window,
      // the person agreed to something else than what would happen now.
      if (body.live !== undefined && body.live !== (armed === a.id))
        throw Error(
          armed === a.id
            ? 'Auto-apply was just turned on in another window, so approving now sends this right away. Approve again if that’s what you want.'
            : 'Auto-apply was just turned off in another window, so approving now only lines this up. Approve again if that’s what you want.',
        )
      if (!j.review || body.signature !== j.review.signature || !body.confirm)
        throw Error('Review the current questions before approving.')
      if (j.review.ask.length) j.approval = approval(j.review, body.values)
      j.qualified = scope(a, j)
      j.status = 'ready'
      j.note = 'Approved for this posting.'
      event(a, j, 'ready')
      save(a)
      if (armed === a.id && count(a) < a.profile.daily)
        await task(a, (pass) => handle(a, j, true, pass)).catch((error) => {
          // The approval stands. A board that is down for a moment is tried again later.
          if (error.code !== 'unreachable') throw error
        })
      return { status: j.status, note: j.note }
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
