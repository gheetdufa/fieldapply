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
import { detail } from './detail.js'
import { help } from './help.js'
import { activity } from './history.js'
import { $ } from './html.js'
import { inbox, results, visibleJobs } from './jobs.js'
import { jump, license, noteChanges, picked, profile, setLicense, settle, unsaved } from './profile.js'
import { promptText } from './prompt.js'
import { parse, remember } from './route.js'
import { alertUser, masthead, modal, status, takeUndo } from './shell.js'
import { inGroup } from './status.js'
import { addToken, showTokens } from './tokens.js'
import { action, app, demo, load, request } from './store.js'

async function reload(render = true) {
  await load()
  if (render) draw()
}
function draw() {
  // Rendering replaces the page, which would drop a keyboard user back at the top.
  const { act, id: key } = document.activeElement?.dataset || {}
  remember()
  masthead()
  status()
  if (app.tab === 'profile' && !demo()) profile()
  else if (app.tab === 'history') activity()
  else inbox()
  if (act && !modal.open)
    [...document.querySelectorAll('[data-act]')]
      .find((el) => el.dataset.act === act && (el.dataset.id || '') === (key || ''))
      ?.focus({ preventScroll: true })
}
document.addEventListener('input', (e) => {
  if (e.target.closest('#setup')) noteChanges()
  if (e.target.id === 'query') {
    app.term = e.target.value
    app.limit = 40
    results()
  }
})

async function mutate(op, body = {}, after) {
  const result = await action(op, body)
  if (result.id) app.id = result.id
  await reload()
  if (after) await after()
}
async function switchTo(which) {
  modal.close()
  app.term = ''
  app.id = which
  app.tab = 'inbox'
  app.filter = 'all'
  app.limit = 40
  await reload()
  window.scrollTo(0, 0)
}
async function run(fn, button) {
  if (app.working) return
  app.working = true
  button?.classList.add('busy')
  document.body.setAttribute('aria-busy', 'true')
  status()
  const timer = setInterval(async () => {
    try {
      await reload(false)
      status()
    } catch {}
  }, 1500)
  try {
    await fn()
  } catch (e) {
    alertUser(e.message, true)
  } finally {
    app.working = false
    button?.classList.remove('busy')
    document.body.removeAttribute('aria-busy')
    clearInterval(timer)
    status()
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    alertUser('Copied.')
  } catch {
    alertUser('Your browser blocked copying. Select the text and copy it yourself.', true)
  }
}
// After a decision, go to the next job in the review or finish. Outside a review, just close.
async function advance(jobId) {
  if (!app.reviewing) return modal.close()
  const open = (id) => app.state.jobs.some((j) => j.id === id && inGroup(j, app.reviewing))
  const at = app.queue.indexOf(jobId)
  const next = [...app.queue.slice(at + 1), ...app.queue.slice(0, at)].find(open)
  if (next) return detail(next)
  app.reviewing = ''
  reviewed()
}
const jobData = () => ({ jobId: app.job.id, token: app.job.token })
let held = null
window.addEventListener('beforeunload', (e) => {
  if (app.tab === 'profile' && unsaved()) e.preventDefault()
})
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-act]')
  if (!button) return
  const { act, id: key } = button.dataset
  // These leave the form behind, so anything typed there would be lost.
  const leaving = ['inbox', 'history', 'demo', 'switch', 'exit'].includes(act)
  if (leaving && app.tab === 'profile' && unsaved()) {
    held = button
    return leaveProfile()
  }
  if (act === 'discard') {
    modal.close()
    settle()
    return held?.isConnected ? held.click() : undefined
  }
  if (act === 'save-first') {
    modal.close()
    return $('#setup').requestSubmit()
  }
  if (act === 'close') {
    modal.close()
    return
  }
  if (act === 'pause') {
    await action('pause')
    await reload()
    return alertUser('Paused. Any click already in progress may finish.')
  }
  if (app.working) return
  if (act === 'copy-text') return copy(key)
  // Pages from an older server do not report this, so only an explicit no counts.
  if (app.state.formChecks === false && (['inspect', 'enable'].includes(act) || (act === 'run' && demo())))
    return needsBrowser()
  if (['profile', 'inbox', 'history'].includes(act)) {
    if (act === 'profile' && demo()) return profiles()
    app.tab = act
    draw()
    window.scrollTo(0, 0)
    return
  }
  switch (act) {
    case 'help':
      return help()
    case 'agent':
      return agentSetup()
    case 'copy':
      try {
        await navigator.clipboard.writeText(promptText)
        $('#copied').textContent = 'Copied'
      } catch {
        $('#promptText').select()
        $('#copied').textContent = 'Select Copy in your browser.'
      }
      return
    case 'add':
      return addJob()
    case 'profiles':
      return profiles()
    case 'edit-profile':
      modal.close()
      app.tab = 'profile'
      draw()
      return
    case 'section':
      modal.close()
      app.tab = 'profile'
      draw()
      return jump(key)
    case 'jump':
      return jump(key)
    case 'enable':
      return enable()
    case 'license':
      $('#licenses').insertAdjacentHTML('beforeend', license())
      noteChanges()
      return $('#licenses > :last-child [name=type]').focus()
    case 'remove':
      button.closest('.license').remove()
      return noteChanges()
    case 'filter':
      app.filter = key
      app.limit = 40
      return inbox()
    case 'clear':
      app.term = ''
      inbox()
      return $('#query').focus()
    case 'more':
      app.limit += 40
      return inbox()
    case 'boards':
      return boards()
  }
  await run(async () => {
    switch (act) {
      case 'credits':
        return credits()
      case 'refill':
        return credits('request')
      case 'forget':
        return credits('forget')
      case 'brief':
        return makeBrief()
      case 'bookmark': {
        const j = await action('detail', { jobId: key })
        await mutate('bookmark', { jobId: key, token: j.token, saved: !j.saved })
        return
      }
      case 'browse':
        return mutate('startSearch', { field: key, titles: '', locations: '', version: app.state.version })
      case 'demo':
        return switchTo('demo')
      case 'switch':
        return switchTo(key)
      case 'exit':
        return switchTo(app.state.profiles[0].id)
      case 'reset':
        app.filter = 'all'
        return mutate('reset')
      case 'review':
        app.reviewing = key
        app.queue = app.state.jobs.filter((j) => inGroup(j, key)).map((j) => j.id)
        return app.queue.length ? detail(app.queue[0]) : modal.close()
      case 'detail':
        app.reviewing = ''
        app.queue = visibleJobs().map((j) => j.id)
        return detail(key)
      case 'step':
        return detail(app.queue[app.queue.indexOf(app.job.id) + Number(key)])
      case 'keep': {
        const { id: jobId, token, saved } = app.job
        return mutate('bookmark', { jobId, token, saved: !saved }, () => detail(jobId))
      }
      case 'inspect':
        return mutate('inspect', jobData(), () => detail(app.job.id))
      case 'undo':
        return takeUndo()?.()
      case 'skip': {
        const { id: jobId, title } = app.job
        await mutate(act, jobData())
        await advance(jobId)
        return alertUser('Skipped ' + title + '.', false, async () => {
          const j = await action('detail', { jobId })
          await mutate('restore', { jobId, token: j.token })
          alertUser('Put back on your list.')
        })
      }
      case 'external':
      case 'restore':
        await mutate(act, jobData())
        await advance(app.job.id)
        return alertUser(act === 'external' ? 'Marked as applied.' : 'Restored to your list.')
      case 'run':
      case 'refresh':
        await mutate(act)
        alertUser(act === 'run' ? 'Run finished. Check the results below.' : 'Search complete.')
        return
    }
  }, button)
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'sort') {
    app.sort = e.target.value
    return results()
  }
  if (e.target.closest('#setup')) queueMicrotask(noteChanges)
  if (e.target.matches('#setup [name=pdf]')) return picked(e.target)
  if (!e.target.matches('#setup [name=field]')) return
  const f = $('#setup').elements
  const preset = app.state.presets[f.field.value]
  const before = Object.fromEntries(['titles', 'exclude', 'boards'].map((k) => [k, f[k].value]))
  for (const k of ['titles', 'exclude', 'boards']) {
    f[k].value = preset[k]
    if (f[k].closest('[data-tokens]')) showTokens(f[k])
  }
  f.licenseRequired.checked = f.field.value === 'clinical'
  f.allowExact.checked = false
  setLicense()
  if (preset.titles === before.titles && preset.boards === before.boards) return
  alertUser('Loaded titles and employers for ' + preset.name + '.', false, () => {
    for (const k in before) {
      f[k].value = before[k]
      showTokens(f[k])
    }
    noteChanges()
  })
})
document.addEventListener('submit', async (e) => {
  e.preventDefault()
  const form = e.target,
    f = form.elements,
    values = new FormData(form)
  await run(async () => {
    if (form.id === 'startSearch') {
      app.term = ''
      app.filter = 'all'
      await mutate('startSearch', { ...Object.fromEntries(values), version: app.state.version })
      return
    }
    if (form.id === 'redeem') {
      const code = values.get('invite')
      f.invite.value = ''
      await credits('redeem', { code })
      return
    }
    if (form.id === 'addJob') {
      const { jobId } = await action('import', Object.fromEntries(values)).catch((error) => {
        // Unsupported sites need a title. Show where to type it.
        if (!values.get('title')) form.querySelector('details').open = true
        throw error
      })
      app.term = ''
      app.filter = 'all'
      await reload()
      await detail(jobId)
      return
    }
    if (form.id === 'create') {
      await mutate('create', { label: values.get('name') })
      modal.close()
      app.tab = 'profile'
      draw()
      return
    }
    if (form.id === 'enable') {
      modal.close()
      await mutate('arm', { confirm: values.get('confirm'), version: app.state.version })
      return
    }
    if (form.id === 'setup') {
      const stuck = [...form.querySelectorAll('[data-tokens] input')].find((input) => !addToken(input))
      if (stuck) {
        stuck.focus()
        throw Error('Finish or clear the highlighted box, then save again.')
      }
      const p = { ...app.state.profile }
      for (const k of Object.keys(p)) if (f[k] && typeof p[k] === 'string') p[k] = f[k].value
      p.daily = f.daily.value
      p.licenseRequired = f.licenseRequired.checked
      p.allowExact = f.allowExact.checked
      p.credentials = Array.from(form.querySelectorAll('.license')).map((row) => {
        const read = (k) => row.querySelector('[name="' + k + '"]')
        return {
          type: read('type').value,
          state: read('state').value,
          expires: read('expires').value,
          active: read('active').checked,
          independent: read('independent').checked,
        }
      })
      const pdf = f.pdf.files[0]
      let resume
      if (pdf) {
        if (pdf.size > 5 * 1024 * 1024) throw Error('Choose a PDF under 5 MB.')
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result.split(',')[1])
          reader.onerror = reject
          reader.readAsDataURL(pdf)
        })
        resume = { data, name: pdf.name }
      }
      await action('save', {
        label: f.label.value,
        profile: p,
        resume,
        removeResume: f.removeResume?.checked,
      })
      app.tab = 'inbox'
      app.term = ''
      app.filter = 'all'
      await reload()
      window.scrollTo(0, 0)
      if (e.submitter?.value === 'search') await mutate('refresh')
      return alertUser(
        app.state.missing.length
          ? 'Saved. Add ' + app.state.missing.join(', ') + ' to enable auto-apply.'
          : 'Profile saved.',
      )
    }
    if (form.id === 'answers') {
      const answers = {}
      app.job.review.ask.forEach(
        (q, i) => (answers[q.key] = q.multiple ? values.getAll('a' + i) : values.get('a' + i)),
      )
      const data = {
        ...jobData(),
        signature: app.job.review.signature,
        values: answers,
        confirm: f.confirm.checked,
      }
      await mutate('approve', data)
      await advance(app.job.id)
      alertUser(
        demo() ? 'Queued. Run the simulation to finish.' : 'Approval saved. Check application status.',
      )
    }
  }, e.submitter)
})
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
  else if (inPanel && e.key === 's') press('[data-act=keep]')
  else if (!modal.open && e.key === '?') press('[data-act=help]')
})
window.addEventListener('popstate', async () => {
  const { id, tab } = parse(location.hash)
  modal.close()
  app.tab = tab
  if ((id || app.state.profiles[0].id) !== app.id) {
    app.id = id
    app.filter = 'all'
    app.term = ''
  }
  await reload().catch(() => switchTo(''))
})
Object.assign(app, parse(location.hash))
await reload().catch(() => switchTo(''))
setInterval(async () => {
  if (
    !app.working &&
    app.tab !== 'profile' &&
    !modal.open &&
    !document.activeElement?.matches('input,select,textarea') &&
    !document.hidden
  ) {
    try {
      const { revision } = await request('/revision')
      if (
        !app.working &&
        app.tab !== 'profile' &&
        !modal.open &&
        revision !== app.state.revision &&
        !document.activeElement?.matches('input,select,textarea')
      )
        await reload()
    } catch {
      alertUser('Server disconnected. Reopen FieldApply.', true)
    }
  }
}, 3500)
