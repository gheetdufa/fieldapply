import { inbox, results } from './jobs.js'
import { detail } from './detail.js'
import { license, profile, setLicense } from './profile.js'
import { agentSetup, addJob, profiles, enable } from './dialogs.js'
import { credits, makeBrief } from './credits.js'
import { history } from './history.js'
import { page, modal, alertUser, dialog, status, heading } from './shell.js'
import { stamp } from './time.js'
import { complete, pill, inGroup } from './status.js'
import { $, esc, btn, options, check } from './html.js'
import { icon } from './icons.js'
import { promptText } from './prompt.js'
import { app, demo, action, credit, load, request } from './store.js'
async function reload(render = true) {
  await load()
  if (render) draw()
}
function draw() {
  $('#side').innerHTML = `<div class="mast">
    <button class="brand" data-act="inbox"><img src="/mark.svg" alt=""><span>Field<i>Apply</i></span></button>
    <nav aria-label="Workspace">${[
      ['inbox', 'Applications'],
      ['profile', 'Profile & search'],
      ['history', 'History'],
    ]
      .map(([k, label]) => btn(k, label, '', app.tab === k ? 'active' : ''))
      .join('')}</nav>
    <div class="utility">${btn('agent', 'Agent setup', 'terminal', 'link')}${demo() ? btn('exit', 'Exit practice', 'right') : btn('credits', 'Credits', '', 'link')}
    <button class="profile" aria-label="Choose profile" data-act="profiles">${icon('user')}<span>${esc(app.state.label)}</span>${icon('down')}</button></div>
  </div>`
  status()
  if (app.tab === 'profile' && !demo()) profile()
  else if (app.tab === 'history') history()
  else inbox()
}
document.addEventListener('input', (e) => {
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
async function run(fn) {
  if (app.working) return
  app.working = true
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
    clearInterval(timer)
    status()
  }
}
const jobData = () => ({ jobId: app.job.id, token: app.job.token })
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-act]')
  if (!button) return
  const { act, id: key } = button.dataset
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
  if (['profile', 'inbox', 'history'].includes(act)) {
    if (act === 'profile' && demo()) return profiles()
    app.tab = act
    draw()
    window.scrollTo(0, 0)
    return
  }
  switch (act) {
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
    case 'enable':
      return enable()
    case 'license':
      return $('#licenses').insertAdjacentHTML('beforeend', license())
    case 'remove':
      return button.closest('.license').remove()
    case 'filter':
      app.filter = key
      app.limit = 40
      return inbox()
    case 'more':
      app.limit += 40
      return inbox()
    case 'boards':
      return dialog(
        'Board coverage',
        app.state.stats
          .map(
            (s) =>
              '<div class="well"><b>' +
              esc(s.source) +
              '</b><p>' +
              esc(
                s.error ||
                  s.count +
                    ' matches from ' +
                    s.total +
                    ' postings' +
                    (s.more ? ' · next page on refresh' : ''),
              ) +
              '</p></div>',
          )
          .join(''),
      )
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
      case 'demo':
        return switchTo('demo')
      case 'switch':
        return switchTo(key)
      case 'exit':
        return switchTo(app.state.profiles[0].id)
      case 'reset':
        app.filter = 'all'
        return mutate('reset')
      case 'detail':
        return detail(key)
      case 'inspect':
        return mutate('inspect', jobData(), () => detail(app.job.id))
      case 'external':
      case 'skip':
      case 'restore':
        await mutate(act, jobData())
        modal.close()
        return
      case 'run':
      case 'refresh':
        await mutate(act)
        alertUser(act === 'run' ? 'Run finished. Check the results below.' : 'Search complete.')
        return
    }
  })
})
document.addEventListener('change', (e) => {
  if (!e.target.matches('#setup [name=field]')) return
  const f = $('#setup').elements
  const preset = app.state.presets[f.field.value]
  for (const k of ['titles', 'exclude', 'boards']) f[k].value = preset[k]
  f.licenseRequired.checked = f.field.value === 'clinical'
  f.allowExact.checked = false
  setLicense()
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
      const { jobId } = await action('import', Object.fromEntries(values))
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
      modal.close()
      alertUser(
        demo() ? 'Queued. Run the simulation to finish.' : 'Approval saved. Check application status.',
      )
    }
  })
})
await reload()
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
