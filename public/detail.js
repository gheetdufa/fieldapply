import { place } from './employers.js'
import { btn, check, esc, readable, tileFor } from './html.js'
import { icon } from './icons.js'
import { dialog } from './shell.js'
import { complete, groups, meaning, pill } from './status.js'
import { action, app, demo } from './store.js'
import { ago } from './time.js'

// Boards send one long string with bullets between blocks. Short lines without an
// ending are almost always headings.
function prose(text) {
  return readable(text || 'This posting has no description here. Open the original to read it.')
    .split(' • ')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line.length < 64 && !/[.,;!?]$/.test(line) ? `<h4>${esc(line)}</h4>` : `<p>${esc(line)}</p>`,
    )
    .join('')
}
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
        return `<label class="check"><input type="${f.multiple ? 'checkbox' : 'radio'}" name="${name}" value="${esc(o)}" ${
          f.multiple ? '' : required
        } ${on ? 'checked' : ''}>${esc(o)}</label>`
      })
      .join('')}</fieldset>`
  const attrs = `name="${name}" ${required}`
  const type = ['email', 'tel', 'url', 'number', 'date'].includes(f.type) ? f.type : 'text'
  const field = f.options.length
    ? `<select ${attrs}><option value="">Choose an answer</option>${f.options
        .map((o) => `<option ${o === before ? 'selected' : ''}>${esc(o)}</option>`)
        .join('')}</select>`
    : f.type === 'textarea'
      ? `<textarea rows="4" ${attrs}>${esc(before)}</textarea>`
      : `<input type="${type}" value="${esc(before)}" ${attrs}>`
  return `<label><span>${label}</span>${help}${field}</label>`
}
export async function detail(jobId) {
  app.job = await action('detail', { jobId })
  const j = app.job,
    m = j.fit
  const locked = [...complete, 'skipped', 'submitting', 'uncertain'].includes(j.status)
  const saved = j.approval && j.approval.signature === j.review?.signature ? j.approval.values : {}
  const live = app.state.armed === app.id
  const item = app.state.jobs.find((x) => x.id === j.id) || j
  let html = `<div class="job-head">${tileFor(j.company)}<div><h2>${esc(j.title)}</h2><p>${esc(
    [j.company, place({ location: j.location, mode: m.mode }), ago(j.date)].filter(Boolean).join(' · '),
  )}</p>${pill(item)}</div></div>`
  if (!demo())
    html += `<div class="actions"><a class="button" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">Open the original posting ${icon('out')}</a></div>`
  const tone = groups.attention(item) ? 'handoff' : complete.includes(item.status) ? 'good' : ''
  html += `<div class="meaning ${tone}">${icon(tone === 'good' ? 'check' : 'info')}<div><p>${meaning[item.status]}</p>${
    j.note && j.note !== m.blocked ? '<p>' + esc(j.note) + '</p>' : ''
  }</div></div>`
  if (!demo() && !j.manualOnly && app.state.sponsored)
    html +=
      '<details><summary>AI checklist</summary><p>Lists what this posting asks for. The sponsor sends the public posting to OpenAI, never your résumé or answers. Check it against the posting yourself.</p><div id="brief">' +
      btn('brief', 'Make a checklist for up to $0.01') +
      '</div></details>'
  if (!locked) {
    if (m.blocked)
      html +=
        `<div class="meaning"><p>${esc(m.blocked)}</p></div>` +
        (j.manualOnly ? '' : '<div class="actions">' + btn('edit-profile', 'Edit profile', 'user') + '</div>')
    if (m.checks.length || m.evidence?.length)
      html += `<section class="fit"><h3>Check before applying</h3><ul>${m.checks
        .map((c) => `<li>${icon('search')}${esc(c)}</li>`)
        .join('')}</ul>${(m.evidence || [])
        .slice(0, 2)
        .map((c) => `<blockquote>${esc(readable(c).replace(/^[•\s]+/, ''))}</blockquote>`)
        .join('')}</section>`
    if (j.review && !m.blocked) {
      html +=
        '<form class="stack" id="answers"><h3>' +
        (j.review.ask.length ? 'Questions for you' : 'Review this application') +
        '</h3><small>Use your exact details. Leave optional questions blank to omit them. Answers are only used for this job.</small>' +
        j.review.ask.map((f, i, all) => ask(f, i, all, saved)).join('') +
        `<div class="sent"><b>Filled in from your profile</b><dl>${j.review.fill
          .map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(f.value ?? app.state.resume ?? '')}</dd>`)
          .join('')}</dl></div>` +
        check(
          'confirm',
          'I checked this posting, meet the requirements and authorize these answers for this role.',
          false,
          true,
        ) +
        '</form>'
    }
  }
  // One main action per status, always in the same place.
  const canAnswer = !locked && j.review && !m.blocked
  const offsite = !demo() && ['manual', 'uncertain'].includes(j.status)
  const main = canAnswer
    ? `<button class="primary" type="submit" form="answers">${live ? 'Approve & send now' : 'Approve for the queue'}</button>`
    : !locked && !m.blocked
      ? btn('inspect', j.status === 'manual' ? 'Check the form again' : 'Check the form', '', 'primary')
      : j.status === 'skipped'
        ? btn('restore', 'Restore', '', 'primary')
        : ''
  const hint = canAnswer
    ? live
      ? 'Auto-apply is on, so this is sent as soon as you approve it.'
      : 'Nothing is sent until you turn on auto-apply.'
    : main && !locked
      ? 'Reads the questions only. Nothing is typed, uploaded or sent.'
      : ''
  const foot =
    (hint && `<small>${hint}</small>`) +
    (!locked ? btn('skip', 'Skip job') : '') +
    (!demo() && !complete.includes(j.status) && !['submitting', 'skipped'].includes(j.status)
      ? btn('external', offsite ? 'Mark as applied' : 'I applied elsewhere', '', offsite ? '' : 'link')
      : '') +
    main
  // Show the posting straight away while deciding. Tuck it away once there are questions to answer.
  const reading = groups.review(item) && !j.review
  html += `<details class="description" ${reading ? 'open' : ''}><summary>Job description</summary><div class="posting">${prose(j.description)}</div></details>`
  const at = app.queue.indexOf(j.id)
  const step = (by, name, k) =>
    `<button type="button" data-act="step" data-id="${by}" aria-label="${name}" title="${name}" ${app.queue[at + by] ? '' : 'disabled'}>${icon(k)}</button>`
  const several = at >= 0 && app.queue.length > 1
  dialog(several ? `Job ${at + 1} of ${app.queue.length}` : 'Job details', html, {
    sheet: true,
    foot,
    tools:
      (several ? step(-1, 'Previous job', 'left') + step(1, 'Next job', 'right') : '') +
      `<button type="button" class="save ${item.saved ? 'selected' : ''}" data-act="keep" aria-pressed="${!!item.saved}" aria-label="${item.saved ? 'Remove from saved' : 'Save for later'}" title="${item.saved ? 'Remove from saved' : 'Save for later'}">${icon('save')}</button>`,
  })
}
