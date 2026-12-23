import { savedChecklist } from './credits.js'
import { place } from './employers.js'
import { $, btn, check, esc, exact, facts, readable, tileFor } from './html.js'
import { icon } from './icons.js'
import { morph } from './morph.js'
import { plural, setupSteps } from './next.js'
import { prose } from './prose.js'
import { alertUser, dialog, showing } from './shell.js'
import { complete, explain, groups, pill } from './status.js'
import { action, app, demo, limitReached, live } from './store.js'
import { ago, stamp } from './time.js'

function ask(f, i, prompts, saved = {}) {
  const repeated = prompts.filter((prompt) => prompt.label === f.label)
  const kind = f.multiple ? 'select all that apply' : f.options.length ? 'choose one' : 'enter a response'
  const context = repeated.length > 1 ? ` (${repeated.indexOf(f) + 1} of ${repeated.length}, ${kind})` : ''
  const label = `${esc(f.label + context)}${f.required ? '' : ' <span class="optional">Optional</span>'}`
  const help = f.help ? `<span class="hint">${esc(f.help)}</span>` : ''
  const name = 'a' + i
  const required = f.required ? 'required' : ''
  const before = saved[f.key]
  // Up to six choices are one tap each. Nothing is ever chosen in advance unless
  // the applicant already approved this exact answer for this exact form.
  if (f.options.length && (f.multiple || f.options.length <= 6))
    return `<fieldset class="choices"><legend>${label}${help ? '<br>' + help : ''}</legend>${f.options
      .map((o) => {
        const on = f.multiple ? before?.includes(o) : before === o
        return `<label class="check"><input type="${f.multiple ? 'checkbox' : 'radio'}" name="${name}" value="${exact(o)}" ${
          f.multiple ? '' : required
        } ${on ? 'checked' : ''}>${esc(o)}</label>`
      })
      .join('')}${
      f.required || f.multiple
        ? ''
        : `<label class="check"><input type="radio" name="${name}" value="" ${before ? '' : 'checked'}>Leave blank</label>`
    }</fieldset>`
  // The employer's own limits, so a problem shows here instead of at their end.
  const limits = Object.entries({ ...(f.type === 'number' && { step: 'any' }), ...f.limits })
    .map(([key, value]) => `${key}="${exact(value)}"`)
    .join(' ')
  const attrs = `name="${name}" ${required} ${limits}`
  const type = ['email', 'tel', 'url', 'number', 'date'].includes(f.type) ? f.type : 'text'
  const field = f.options.length
    ? `<select ${attrs}><option value="">Choose an answer</option>${f.options
        .map((o) => `<option value="${exact(o)}" ${o === before ? 'selected' : ''}>${esc(o)}</option>`)
        .join('')}</select>`
    : f.type === 'textarea'
      ? `<textarea rows="4" ${attrs}>${esc(before)}</textarea>`
      : `<input type="${type}" value="${esc(before)}" ${attrs}>`
  return `<label><span>${label}</span>${help}${field}</label>`
}
// Typed answers live here until they are approved, so closing the panel, looking at another
// job or losing the connection never throws them away. Nothing is written to disk.
const drafts = new Map()
const slot = (jobId = app.job?.id) => app.id + ' ' + jobId
export const drafting = () => drafts.size > 0
export function dropDraft(jobId) {
  const draft = drafts.get(slot(jobId))
  drafts.delete(slot(jobId))
  return draft
}
export const putDraft = (jobId, draft) => draft && drafts.set(slot(jobId), draft)
export function keepDraft(form) {
  const values = [...new FormData(form)].filter(([name, value]) => name !== 'confirm' && value !== '')
  if (values.length) drafts.set(slot(), { signature: app.job.review.signature, values })
  else dropDraft()
}
function restoreDraft(form) {
  const draft = drafts.get(slot())
  if (!draft) return
  if (draft.signature !== app.job.review.signature) return dropDraft()
  for (const el of form.elements) {
    if (!el.name || el.name === 'confirm') continue
    const mine = draft.values.filter(([name]) => name === el.name).map(([, value]) => value)
    if (['checkbox', 'radio'].includes(el.type))
      el.checked = mine.includes(el.value) || (!mine.length && el.value === '')
    else el.value = mine[0] ?? ''
  }
}

const settled = [...complete, 'skipped', 'submitting', 'uncertain']
const canAnswer = (j) =>
  !settled.includes(j.status) &&
  j.status !== 'manual' &&
  !!j.review &&
  !j.fit.blocked &&
  (demo() || !app.state.missing.length)
// One main action per status, always in the same place.
function footing(j) {
  const m = j.fit
  const open = !settled.includes(j.status)
  const [first] = demo() ? [] : setupSteps(app.state).filter((step) => !step.done)
  const offsite = ['manual', 'uncertain', 'closed'].includes(j.status)
  const answer = canAnswer(j)
  const now = live() && !limitReached()
  const main = answer
    ? `<button class="primary" type="submit" form="answers" data-key="approve">${now ? 'Approve & send now' : 'Approve for the queue'}</button>`
    : open && !m.blocked && j.review && j.status !== 'manual' && first
      ? btn('section', first.label, '', 'primary', first.section)
      : open && !m.blocked && !(demo() && j.status === 'manual')
        ? btn(
            'inspect',
            ['manual', 'closed'].includes(j.status) ? 'Check the form again' : 'Check the form',
            '',
            'primary',
          )
        : ['skipped', 'external'].includes(j.status)
          ? btn(
              'restore',
              j.status === 'external' ? 'I didn’t apply' : 'Restore',
              '',
              j.status === 'external' ? '' : 'primary',
            )
          : ''
  const hint = answer
    ? demo()
      ? 'Practice only. Nothing leaves this computer.'
      : now
        ? 'Auto-apply is on, so this is sent as soon as you approve it.'
        : live()
          ? 'Today’s limit is used up, so this waits until tomorrow.'
          : 'Nothing is sent until you turn on auto-apply.'
    : main.includes('data-act="inspect"')
      ? 'Reads the questions only. Nothing is typed, uploaded or sent.'
      : ''
  const buttons =
    (open ? btn('skip', 'Skip job') : '') +
    (!demo() && j.status === 'uncertain' ? btn('unsent', 'It never arrived', '', 'link') : '') +
    (!demo() && ![...complete, 'submitting', 'skipped'].includes(j.status)
      ? btn('external', offsite ? 'Mark as applied' : 'I applied elsewhere', '', offsite ? '' : 'link')
      : '') +
    main
  return buttons && `<small ${hint ? '' : 'hidden'}>${hint}</small>` + buttons
}
// Auto-apply can change in another window while a job is open. Approving then means
// something else, so the panel follows along without touching the answers.
export function refreshPanel() {
  const form = $('#answers')
  if (!form || !showing()) return
  const now = String(live())
  if (form.dataset.live === now && form.dataset.spent === String(limitReached())) return
  const turned = form.dataset.live !== now
  form.dataset.live = now
  form.dataset.spent = String(limitReached())
  const error = $('#modalError').outerHTML
  morph($('.foot'), error + footing(app.job))
  // The button just started to mean "send now". Give a tap that was already on its way time to miss.
  const button = $('.foot .primary')
  if (turned && live() && button) {
    button.disabled = true
    setTimeout(() => (button.disabled = false), 1500)
  }
  if (turned)
    alertUser(
      live()
        ? 'Auto-apply was just turned on. Approving now sends this right away.'
        : 'Auto-apply was just turned off. Approving now only lines this up.',
      true,
    )
}
const list = (items) =>
  `<ul class="asks">${items.map((f) => `<li>${esc(f.label)}${f.required === false ? ' <span class="optional">Optional</span>' : ''}</li>`).join('')}</ul>`

let latest = 0
export async function detail(jobId) {
  const mine = ++latest
  const job = await action('detail', { jobId })
  // Only the job asked for last is shown, however the answers arrive.
  if (mine !== latest) return
  app.job = job
  const j = job,
    m = j.fit
  const locked = settled.includes(j.status)
  const saved = j.approval && j.approval.signature === j.review?.signature ? j.approval.values : {}
  const item = app.state.jobs.find((x) => x.id === j.id) || {
    ...j,
    questions: j.review?.ask.length,
  }
  const answer = canAnswer(j)
  let html = `<div class="job-head">${tileFor(j.company)}<div><h2>${esc(j.title)}</h2><p>${facts(
    j.company,
    place({ location: j.location, mode: m.mode }),
    j.date && 'Posted ' + ago(j.date),
  )}</p>${pill(item)}</div></div>`
  if (!demo())
    html += `<div class="actions"><a class="button" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">Open the original posting ${icon('out')}</a></div>`
  const tone = groups.attention(item) ? 'handoff' : complete.includes(item.status) ? 'good' : ''
  // Approving leaves the same words behind as the status itself.
  const note = j.note && j.note !== m.blocked && j.note !== 'Approved for this posting.' ? j.note : ''
  html += `<div class="meaning ${tone}">${icon(tone === 'good' ? 'check' : 'info')}<div><p>${
    item.acted
      ? `${item.status === 'external' ? 'Marked' : 'Sent'} ${stamp(item.acted).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}. `
      : ''
  }${explain(item)}</p>${note && !(demo() && j.status === 'submitted') ? '<p>' + esc(note) + '</p>' : ''}</div></div>`
  const checklist = savedChecklist(j.id)
  if (!demo() && !['manual', 'smartrecruiters'].includes(j.kind) && app.state.sponsored)
    html +=
      `<details ${checklist ? 'open' : ''}><summary>AI checklist</summary>` +
      '<p>Lists what this posting asks for. The sponsor sends the public posting to OpenAI, never your résumé or answers. Check it against the posting yourself.</p><div id="brief">' +
      (checklist || btn('brief', 'Make a checklist for up to $0.01')) +
      '</div></details>'
  if (!locked) {
    if (m.blocked && !j.manualOnly) {
      const [section, label] = /licen[cs]e/i.test(m.blocked)
        ? ['licenses', 'Check your licenses']
        : ['search', 'Edit your search']
      html +=
        `<div class="meaning"><p>${esc(m.blocked)}</p></div>` +
        (/already applied/.test(m.blocked)
          ? ''
          : '<div class="actions">' + btn('section', label, 'user', '', section) + '</div>')
    }
    // What to weigh up only matters once nothing rules the job out.
    if (!m.blocked && (m.checks.length || m.evidence?.length))
      html += `<section class="fit"><h3>Check before applying</h3><ul>${m.checks
        .map((c) => `<li>${icon('search')}${esc(c)}</li>`)
        .join('')}</ul>${(m.evidence || [])
        .slice(0, 2)
        .map((c) => `<blockquote>${esc(readable(c).replace(/^[•\s]+/, ''))}</blockquote>`)
        .join('')}</section>`
    if (j.status === 'manual' && j.asks?.length)
      html += `<section class="fit"><h3>What the form asks</h3><p>Besides your contact details and résumé, have these ready:</p>${list(j.asks)}</section>`
    else if (j.review && !m.blocked && j.status !== 'manual' && !answer)
      html += `<section class="fit"><h3>${j.review.ask.length ? 'What the form asks' : 'This form asks nothing new'}</h3><p>Finish your profile first. Answers belong to the profile you apply with, so changing it later would clear them.</p>${list(j.review.ask)}</section>`
    else if (answer) {
      const left = j.review.left || []
      html +=
        `<form class="stack" id="answers" data-live="${live()}" data-spent="${limitReached()}"><h3>` +
        (j.review.ask.length ? 'Questions for you' : 'Review this application') +
        '</h3><small>Use your exact details. Leave optional questions blank to omit them. Answers are only used for this job.</small>' +
        j.review.ask.map((f, i, all) => ask(f, i, all, saved)).join('') +
        `<div class="sent"><b>Filled in from your profile</b><dl>${j.review.fill
          .map(
            (f) => `<dt>${esc(f.label)}</dt><dd>${esc(f.value ?? (app.state.resume || 'Your résumé'))}</dd>`,
          )
          .join('')}</dl></div>` +
        (left.length
          ? `<details class="left"><summary>${plural(left.length, 'optional question')} left blank</summary><p>FieldApply skips these. To answer them, apply on the employer’s site instead.</p>${list(left)}</details>`
          : '') +
        check(
          'confirm',
          'I checked this posting, meet the requirements and authorize these answers for this role.',
          false,
          true,
        ) +
        '</form>'
    }
  }
  // Show the posting straight away while deciding. Tuck it away once there are questions to answer.
  const reading = groups.review(item) && !j.review
  html += `<details class="description" ${reading ? 'open' : ''}><summary>Job description</summary><div class="posting">${prose(j.description)}</div></details>`
  const at = app.queue.indexOf(j.id)
  const step = (by, name, k) =>
    `<button type="button" data-act="step" data-id="${by}" aria-label="${name}" title="${name}" ${app.queue[at + by] ? '' : 'disabled'}>${icon(k)}</button>`
  const several = at >= 0 && app.queue.length > 1
  dialog(several ? `Job ${at + 1} of ${app.queue.length}` : 'Job details', html, {
    sheet: true,
    foot: footing(j),
    tools:
      (several ? step(-1, 'Previous job', 'left') + step(1, 'Next job', 'right') : '') + bookmark(item.saved),
  })
  if (answer) restoreDraft($('#answers'))
}
const bookmark = (saved) => {
  const name = saved ? 'Remove from saved' : 'Save for later'
  return `<button type="button" class="save ${saved ? 'selected' : ''}" data-act="keep" data-id="" aria-pressed="${!!saved}" aria-label="${name}" title="${name}">${icon('save')}</button>`
}
// Saving is a side note, so it only changes its own button.
export function showSaved(saved) {
  const button = $('.bar [data-act=keep]')
  if (!button) return
  const next = document.createElement('div')
  next.innerHTML = bookmark(saved)
  for (const { name, value } of next.firstChild.attributes) button.setAttribute(name, value)
}
