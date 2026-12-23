import {
  agentSetup,
  addJob,
  boards,
  enable,
  leaveProfile,
  needsBrowser,
  profiles,
  reviewed,
} from './dialogs.js'
import { credits, makeBrief } from './credits.js'
import { detail, drafting, dropDraft, keepDraft, putDraft, refreshPanel, showSaved } from './detail.js'
import { help } from './help.js'
import { activity } from './history.js'
import { $ } from './html.js'
import { inbox, results, visibleJobs } from './jobs.js'
import { plural } from './next.js'
import {
  edits,
  jump,
  license,
  noteChanges,
  picked,
  profile,
  readPdf,
  setLicense,
  settle,
  unsaved,
} from './profile.js'
import { promptText } from './prompt.js'
import { address, parse, remember, returned } from './route.js'
import { alertUser, hideToast, masthead, modal, showing, status, takeUndo } from './shell.js'
import { inGroup } from './status.js'
import { addToken, showTokens } from './tokens.js'
import { action, app, demo, limitReached, live, load, request } from './store.js'

// ---- Showing things

const onProfile = () => app.tab === 'profile' && !demo()
// Draw the screen the person just chose.
function draw(options) {
  remember(options)
  masthead()
  status()
  if (onProfile()) profile()
  else if (app.tab === 'history') activity()
  else inbox()
  // The control that was pressed is gone, so carry on from the top of the new screen.
  if (!options?.replace && !modal.open && document.activeElement === document.body)
    $('#page h1')?.focus({ preventScroll: true })
}
// Bring the current screen up to date without disturbing what the person is doing.
function refresh() {
  masthead()
  status()
  if (onProfile()) noteChanges()
  else if (app.tab === 'history') activity()
  else inbox()
  refreshPanel()
}
async function update() {
  if (await load()) refresh()
}

// ---- Moving around

const scrolls = new Map()
history.scrollRestoration = 'manual'
const leaveScroll = () => scrolls.set(address(), scrollY)
function go(tab) {
  leaveScroll()
  app.tab = tab
  draw()
  scrollTo(0, 0)
}
async function switchTo(which, tab = 'inbox', options) {
  if (app.state) leaveScroll()
  if (which === 'demo' && !demo()) app.home = app.id
  // An Undo belongs to the profile it came from.
  hideToast()
  modal.close()
  Object.assign(app, { id: which, tab, term: '', filter: 'all', limit: 40 })
  await load()
  draw(options)
  scrollTo(0, 0)
}
async function visit({ id, tab }) {
  const which = id || app.state.profiles[0].id
  if (which !== app.id)
    await switchTo(which, tab, { replace: true }).catch(() => switchTo('', 'inbox', { replace: true }))
  else {
    app.tab = tab
    draw({ replace: true })
  }
  scrollTo(0, scrolls.get(address()) || 0)
}
// Anything that leaves the profile form asks first when there is typing to lose.
let held = null,
  afterSave = null
function guard(next) {
  if (!onProfile() || !unsaved()) return next()
  // An Undo for something typed here means nothing on the next screen.
  hideToast()
  leaveProfile()
  held = next
}
modal.addEventListener('close', () => (held = null))

// ---- Doing things

const oops = (error, here) => {
  if (error.offline) status()
  alertUser(error.message, true)
}
// Looking at something never waits for work in progress.
const look = (fn) => Promise.resolve().then(fn).catch(oops)
async function run(fn, button) {
  if (app.working)
    return alertUser(
      app.state.armed
        ? 'FieldApply is busy sending. Pause it first, or try again when it finishes.'
        : 'FieldApply is still working. Try again when it finishes.',
    )
  app.working = true
  button?.setAttribute('aria-busy', 'true')
  status()
  try {
    await fn()
  } catch (error) {
    await load().catch(() => {})
    refresh()
    oops(error)
  } finally {
    app.working = false
    button?.removeAttribute('aria-busy')
    status()
  }
}
async function mutate(op, body = {}) {
  const owner = app.id
  const result = await action(op, body)
  if (app.id === owner && result.id) app.id = result.id
  await update()
  return { ...result, here: app.id === (result.id || owner) }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    alertUser('Copied.')
  } catch {
    alertUser('Your browser blocked copying. Select the text and copy it yourself.', true)
  }
}
const jobData = () => ({ jobId: app.job.id, token: app.job.token })
const listed = (jobId) => app.state.jobs.find((j) => j.id === jobId)
// After a decision, go to the next job in the review or finish. Outside a review, just close.
async function advance(jobId) {
  if (!app.reviewing) return modal.close()
  const open = (id) => listed(id) && inGroup(listed(id), app.reviewing)
  const at = app.queue.indexOf(jobId)
  const next = [...app.queue.slice(at + 1), ...app.queue.slice(0, at)].find(open)
  if (next) return detail(next)
  reviewed()
}
async function setSaved(jobId, saved) {
  const { token } = await action('detail', { jobId })
  await action('bookmark', { jobId, token, saved })
}
async function decide(act) {
  const { id: jobId, title } = app.job
  const here = showing(),
    owner = app.id,
    group = app.reviewing
  await action(act, jobData())
  const draft = dropDraft(jobId)
  await update()
  if (showing() === here) await advance(jobId)
  const said = {
    skip: `Skipped ${title}.`,
    external: `Marked ${title} as applied.`,
    unsent: `${title} is closed. It won’t be sent again.`,
  }
  alertUser(said[act], false, async () => {
    const { token } = await action('detail', { id: owner, jobId })
    await action('restore', { id: owner, jobId, token })
    putDraft(jobId, draft)
    await update()
    if (modal.open) {
      app.reviewing = group
      await detail(jobId)
    }
    alertUser('Put back on your list.')
  })
}
function found(j) {
  if (!j) return 'Finished checking the form.'
  if (j.status === 'questions') return `The form asks ${plural(j.questions, 'question')}.`
  if (j.status === 'closed') return 'This posting is closed.'
  if (j.status === 'manual') return 'You’ll finish this one on the employer’s site.'
  return 'The form asks nothing new.'
}
async function inspect() {
  const { id: jobId, title } = app.job
  const here = showing(),
    owner = app.id
  try {
    await action('inspect', jobData())
  } catch (error) {
    // The panel may show another job by now, so say which one this was about.
    if (showing() !== here) error.message = title + ': ' + error.message
    throw error
  }
  await update()
  if (app.id !== owner) return
  if (showing() !== here) return alertUser(title + ': ' + found(listed(jobId)))
  await detail(jobId)
  alertUser(found(listed(jobId)))
}
const spent = () =>
  `Today’s limit of ${app.state.profile.daily} is used up. What you approved goes out tomorrow.`
function searched() {
  const { stats, jobs } = app.state
  const failed = stats.filter((s) => s.error).length
  if (stats.length && failed === stats.length)
    return alertUser(
      'None of your employers’ job boards responded. Check your internet connection, then try again.',
      true,
    )
  const matches = jobs.filter((j) => inGroup(j, 'all')).length
  alertUser(
    `Search complete. ${plural(matches, 'job')} on your list.` +
      (failed ? ` ${plural(failed, 'employer')} did not respond.` : ''),
  )
}
async function runNow() {
  const before = app.state.attempts
  const { here } = await mutate('run')
  if (!here) return
  const { jobs, attempts } = app.state
  const sent = attempts - before
  if (demo()) {
    const waiting = jobs.filter((j) => inGroup(j, 'attention')).length
    return alertUser(
      `Run finished. ${plural(sent, 'application')} went through${waiting ? `, ${plural(waiting, 'job')} stopped` : ''}.`,
    )
  }
  alertUser(
    limitReached()
      ? spent()
      : sent
        ? `Run finished. ${plural(sent, 'application')} sent.`
        : 'Run finished. Nothing was ready to send.',
  )
}

// ---- Clicks

window.addEventListener('beforeunload', (e) => {
  if ((onProfile() && unsaved()) || drafting()) e.preventDefault()
})
document.querySelector('.skip').addEventListener('click', (e) => {
  // The address bar holds the current screen, so don't follow the link there.
  e.preventDefault()
  $('#page').focus()
  $('#page').scrollIntoView()
})
// The second half of a double click would land on the next job.
const once = new Set(['skip', 'external', 'unsent', 'restore', 'inspect', 'bookmark', 'keep', 'undo'])
const needsForms = (act) => ['inspect', 'enable'].includes(act) || (act === 'run' && demo())
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-act]')
  if (!button) return
  const { act, id: key } = button.dataset
  if (e.detail > 1 && once.has(act)) return
  // Pages from an older server do not report this, so only an explicit no counts.
  if (app.state.formChecks === false && needsForms(act)) {
    await load().catch(() => {})
    if (app.state.formChecks === false) return needsBrowser()
  }
  const pressed = button.getAttribute('aria-pressed') === 'true'
  switch (act) {
    case 'pause':
      try {
        await mutate('pause')
        return alertUser('Paused. An application already being sent may still finish.')
      } catch (error) {
        status()
        return alertUser(
          error.offline ? 'FieldApply isn’t running, so nothing is being sent.' : error.message,
          true,
        )
      }
    case 'close':
      return modal.close()
    case 'discard': {
      const next = held
      settle()
      modal.close()
      return next?.()
    }
    case 'save-first':
      afterSave = held
      modal.close()
      // Something still needs fixing, so stay here.
      if (!$('#setup').checkValidity()) afterSave = null
      return $('#setup').requestSubmit()
    case 'copy-text':
      return copy(key)
    case 'copy':
      try {
        await navigator.clipboard.writeText(promptText)
        $('#copied').textContent = 'Copied'
      } catch {
        $('#promptText').select()
        $('#copied').textContent = 'Select Copy in your browser.'
      }
      return
    case 'inbox':
    case 'history':
      return guard(() => go(act))
    case 'profile':
      if (demo()) return profiles()
      return onProfile() ? scrollTo(0, 0) : go(act)
    case 'section':
      modal.close()
      if (!onProfile()) go('profile')
      return jump(key)
    case 'jump':
      return jump(key)
    case 'demo':
      return guard(() => look(() => switchTo('demo')))
    case 'switch':
      return key === app.id ? modal.close() : guard(() => look(() => switchTo(key)))
    case 'exit': {
      const known = app.state.profiles.some((p) => p.id === app.home)
      return look(() => switchTo(known ? app.home : app.state.profiles[0].id))
    }
    case 'help':
      return help()
    case 'agent':
      return agentSetup()
    case 'credits':
      return look(() => credits())
    case 'brief':
      return look(() => makeBrief())
    case 'add':
      return addJob()
    case 'profiles':
      return profiles()
    case 'enable':
      return enable()
    case 'boards':
      return boards()
    case 'license':
      $('#licenses').insertAdjacentHTML('beforeend', license())
      noteChanges()
      return $('#licenses > :last-child [name=type]').focus()
    case 'remove':
      button.closest('.license').remove()
      noteChanges()
      return $('[data-act=license]').focus()
    case 'filter':
      app.filter = key
      app.limit = 40
      inbox()
      return $('.tabs .active')?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      })
    case 'clear':
      app.term = ''
      inbox()
      return $('#query').focus()
    case 'more': {
      const from = app.limit
      app.limit += 40
      inbox()
      return document.querySelectorAll('.listing .open')[from]?.focus({ preventScroll: true })
    }
    case 'review':
      app.reviewing = key
      app.queue = visibleJobs(key).map((j) => j.id)
      return app.queue.length ? look(() => detail(app.queue[0])) : modal.close()
    case 'detail':
      app.reviewing = ''
      app.queue = visibleJobs().map((j) => j.id)
      return look(() => detail(key))
    case 'step': {
      const by = Number(key)
      let at = app.queue.indexOf(app.job.id) + by
      while (app.queue[at] && !listed(app.queue[at])) at += by
      return app.queue[at] && look(() => detail(app.queue[at]))
    }
    case 'bookmark':
      return look(async () => {
        await setSaved(key, !pressed)
        await update()
      })
    case 'keep': {
      const { id: jobId } = app.job
      const here = showing()
      return look(async () => {
        await setSaved(jobId, !pressed)
        if (showing() === here) showSaved(!pressed)
        await update()
      })
    }
    case 'undo': {
      const undo = takeUndo()
      return undo && look(undo)
    }
  }
  await run(async () => {
    switch (act) {
      case 'refill':
        return credits('request')
      case 'forget':
        return credits('forget')
      case 'browse':
        await mutate('startSearch', {
          field: key,
          titles: '',
          locations: '',
          version: app.state.version,
        })
        scrollTo(0, 0)
        return searched()
      case 'reset':
        app.filter = 'all'
        await mutate('reset')
        return alertUser('Practice starts over.')
      case 'inspect':
        return inspect()
      case 'skip':
      case 'external':
      case 'unsent':
        return decide(act)
      case 'restore': {
        const { id: jobId } = app.job
        const here = showing()
        await mutate('restore', jobData())
        if (showing() === here) await detail(jobId)
        return alertUser('Put back on your list.')
      }
      case 'run':
        return runNow()
      case 'refresh': {
        const { here } = await mutate('refresh')
        return here && searched()
      }
    }
  }, button)
})

// ---- Typing and choosing

document.addEventListener('input', (e) => {
  if (e.target.closest('#setup')) noteChanges()
  if (e.target.closest('#answers')) keepDraft(e.target.form)
  if (e.target.id === 'query') {
    app.term = e.target.value
    app.limit = 40
    results()
  }
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'sort') {
    app.sort = e.target.value
    return results()
  }
  if (e.target.closest('#answers')) return keepDraft(e.target.form)
  if (e.target.closest('#setup')) queueMicrotask(noteChanges)
  if (e.target.matches('#setup [name=pdf]')) return picked(e.target)
  if (e.target.matches('#setup [name=removeResume]') && e.target.checked) {
    // Removing and replacing exclude each other. The last choice counts.
    const { pdf } = $('#setup').elements
    pdf.value = ''
    return picked(pdf)
  }
  if (!e.target.matches('#setup [name=field]')) return
  const f = $('#setup').elements
  const preset = app.state.presets[f.field.value]
  const lists = ['titles', 'exclude', 'boards']
  const before = Object.fromEntries(lists.map((k) => [k, f[k].value]))
  const rules = [app.field, f.licenseRequired.checked, f.allowExact.checked]
  const fill = (values) => {
    for (const k of lists) {
      f[k].value = values[k]
      showTokens(f[k])
    }
  }
  // A custom search starts from what is already there.
  if (f.field.value !== 'custom') fill(preset)
  f.licenseRequired.checked = f.field.value === 'clinical'
  f.allowExact.checked = false
  app.field = f.field.value
  setLicense()
  if (f.titles.value === before.titles && f.boards.value === before.boards) return
  alertUser('Loaded titles and employers for ' + preset.name + '.', false, () => {
    // Undo covers the whole change, including the license rule that came with the field.
    if (!f.field.isConnected) return
    fill(before)
    ;[f.field.value, f.licenseRequired.checked, f.allowExact.checked] = rules
    app.field = rules[0]
    setLicense()
    f.licenseRequired.checked = rules[1] || f.licenseRequired.disabled
    noteChanges()
  })
})

// ---- Forms

async function saveProfile(form, search) {
  const stuck = [...form.querySelectorAll('[data-tokens] input')].find((input) => !addToken(input))
  if (stuck) {
    stuck.focus()
    throw Error('Finish or clear the highlighted box, then save again.')
  }
  const resume = await readPdf(form)
  // Only what was changed here is sent on top of the latest saved profile, so this
  // never undoes something saved in another window.
  const { profile: latest, label } = await request('/state?id=' + encodeURIComponent(app.id))
  await action('save', {
    ...edits({ profile: latest, label }),
    resume,
    removeResume: form.elements.removeResume?.checked,
  })
  settle()
  const next = afterSave
  afterSave = null
  if (next) {
    await load()
    await next()
    return alertUser('Profile saved.')
  }
  Object.assign(app, { tab: 'inbox', term: '', filter: 'all' })
  await load()
  draw()
  scrollTo(0, 0)
  if (search) {
    await mutate('refresh')
    return searched()
  }
  const { missing, stale, jobs } = app.state
  alertUser(
    missing.length
      ? `Saved. Still needed before you can apply: ${missing.join(', ')}.`
      : stale && jobs.length
        ? 'Profile saved. Check for new jobs to search with your changes.'
        : 'Profile saved.',
  )
}
async function approve(values, form) {
  const { id: jobId, company, review } = app.job
  const here = showing()
  const answers = Object.fromEntries(
    review.ask.map((q, i) => [q.key, q.multiple ? values.getAll('a' + i) : values.get('a' + i)]),
  )
  const result = await action('approve', {
    ...jobData(),
    signature: review.signature,
    values: answers,
    confirm: form.elements.confirm.checked,
    live: form.dataset.live === 'true',
  })
  dropDraft(jobId)
  await update()
  // Not sent after all. Stay with this job and show what changed.
  if (['questions', 'manual', 'closed'].includes(result.status)) {
    if (showing() === here) await detail(jobId)
    return alertUser(
      result.status === 'questions'
        ? 'Not sent. The form changed, so please go through its questions again.'
        : 'Not sent. ' + result.note,
      true,
    )
  }
  if (showing() === here) await advance(jobId)
  alertUser(
    result.status === 'submitted'
      ? `Sent to ${company}. Their site showed a confirmation.`
      : result.status === 'uncertain'
        ? `Sent to ${company}, but no confirmation appeared. Check your email.`
        : demo()
          ? 'Approved. Run the simulation to finish.'
          : !live()
            ? 'Approved. It goes out when you turn on auto-apply.'
            : limitReached()
              ? 'Approved. ' + spent()
              : 'Approved, but the employer’s site didn’t respond. FieldApply tries again on the next run.',
  )
}
document.addEventListener('submit', async (e) => {
  e.preventDefault()
  const form = e.target,
    values = new FormData(form)
  if (form.id === 'create')
    return guard(() =>
      run(async () => {
        const { id } = await action('create', { label: values.get('name') })
        await switchTo(id, 'profile')
      }),
    )
  await run(async () => {
    if (form.id === 'startSearch') {
      app.term = ''
      app.filter = 'all'
      await mutate('startSearch', {
        ...Object.fromEntries(values),
        version: app.state.version,
      })
      scrollTo(0, 0)
      return searched()
    }
    if (form.id === 'redeem') {
      const code = values.get('invite')
      form.elements.invite.value = ''
      return credits('redeem', { code })
    }
    if (form.id === 'addJob') {
      const here = showing()
      const { jobId, duplicate } = await action('import', Object.fromEntries(values)).catch((error) => {
        // Unsupported sites need a title. Show where to type it.
        if (!values.get('title') && !error.code && !error.offline) form.querySelector('details').open = true
        throw error
      })
      Object.assign(app, { term: '', filter: 'all', reviewing: '', queue: [] })
      await update()
      if (showing() === here) await detail(jobId)
      return alertUser(duplicate ? 'This job was already on your list. It’s saved now.' : 'Added and saved.')
    }
    if (form.id === 'enable') {
      const before = app.state.attempts
      modal.close()
      const { here } = await mutate('arm', {
        confirm: values.get('confirm'),
        // The profile as it was shown, so a change made elsewhere since then is refused.
        version: form.dataset.version,
      })
      if (!here || !live()) return
      const sent = app.state.attempts - before
      return alertUser(
        limitReached()
          ? spent()
          : sent
            ? `${plural(sent, 'application')} sent so far. Auto-apply stays on.`
            : 'Auto-apply is on. Nothing was ready to send yet.',
      )
    }
    if (form.id === 'setup')
      return saveProfile(form, e.submitter?.value === 'search').catch((error) => {
        afterSave = null
        const box = error.field && form.elements[error.field]
        if (box?.focus) box.focus()
        throw error
      })
    if (form.id === 'answers') return approve(values, form)
  }, e.submitter)
})

// ---- Keys and browser history

// Single keys only act when nobody is typing and no modifier is held.
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select, textarea')) return
  const inPanel = modal.open && modal.classList.contains('sheet')
  const press = (selector) => {
    const target = document.querySelector(selector)
    if (!target || target.disabled) return
    e.preventDefault()
    target.click()
  }
  if (e.key === '/' && !modal.open && $('#query')) {
    e.preventDefault()
    $('#query').focus()
  } else if (inPanel && ['j', 'ArrowRight'].includes(e.key)) press('[data-act=step][data-id="1"]')
  else if (inPanel && ['k', 'ArrowLeft'].includes(e.key)) press('[data-act=step][data-id="-1"]')
  else if (inPanel && e.key === 's' && !e.repeat) press('[data-act=keep]')
  else if (!modal.open && e.key === '?') press('[data-act=help]')
})
window.addEventListener('popstate', () => {
  if (returned()) return
  if (modal.open) modal.close()
  const target = parse(location.hash)
  if (address({ id: target.id || app.state.profiles[0].id, tab: target.tab }) === address()) return
  if (onProfile() && unsaved()) {
    // Stay here, with the question on top, until the person decides.
    history.pushState(null, '', address())
    return guard(() => look(() => visit(target)))
  }
  look(() => visit(target))
})

// ---- Start, then keep up with the server, other windows and agents

if (history.state?.panel) history.replaceState(null, '', location.href)
Object.assign(app, parse(location.hash))
await load()
  .then(() => draw({ replace: true }))
  .catch(() => switchTo('', 'inbox', { replace: true }))
remember({ replace: true })
let today = new Date().toDateString()
async function sync() {
  if (!document.hidden)
    try {
      const was = app.offline
      const { revision } = await request('/revision')
      const day = new Date().toDateString()
      if (was || revision !== app.state.revision || day !== today) {
        today = day
        await update()
      }
    } catch {
      status()
    }
  setTimeout(sync, app.working || app.state.busy ? 1200 : 3500)
}
setTimeout(sync, 1200)
