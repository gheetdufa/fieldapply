import { place } from './employers.js'
import { btn, check, esc, tileFor } from './html.js'
import { icon } from './icons.js'
import { dialog } from './shell.js'
import { complete, groups, meaning, pill } from './status.js'
import { action, app, demo } from './store.js'
import { ago } from './time.js'

// Boards send one long string with bullets between blocks. Short lines without an
// ending are almost always headings.
function prose(text) {
  return String(text || 'This posting has no description here. Open the original to read it.')
    .split(' • ')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line.length < 64 && !/[.,;!?]$/.test(line) ? `<h4>${esc(line)}</h4>` : `<p>${esc(line)}</p>`,
    )
    .join('')
}
function ask(f, i, prompts) {
  const repeated = prompts.filter((prompt) => prompt.label === f.label)
  const kind = f.multiple ? 'select all that apply' : f.options.length ? 'choose one' : 'enter a response'
  const context =
    repeated.length > 1 ? ' · ' + (repeated.indexOf(f) + 1) + ' of ' + repeated.length + ' · ' + kind : ''
  const label = esc(f.label) + (f.required ? ' *' : ' (optional)') + context
  const k = 'a' + i
  let field
  if (f.multiple && f.options.length)
    field =
      '<fieldset class="stack"><legend>' +
      label +
      '</legend>' +
      f.options
        .map(
          (o) =>
            '<label class="check"><input name="' +
            k +
            '" type="checkbox" value="' +
            esc(o) +
            '">' +
            esc(o) +
            '</label>',
        )
        .join('') +
      '</fieldset>'
  else {
    const attrs = ' name="' + k + '" ' + (f.required ? 'required' : '')
    field =
      '<label>' +
      label +
      (f.options.length
        ? '<select' +
          attrs +
          '><option value="">Choose an answer</option>' +
          f.options.map((o) => '<option>' + esc(o) + '</option>').join('') +
          '</select>'
        : f.type === 'textarea'
          ? '<textarea rows="3"' + attrs + '></textarea>'
          : '<input type="' +
            (['email', 'tel', 'url', 'number', 'date'].includes(f.type) ? f.type : 'text') +
            '"' +
            attrs +
            '>') +
      '</label>'
  }
  return '<div class="stack">' + field + (f.help ? '<small>' + esc(f.help) + '</small>' : '') + '</div>'
}
export async function detail(jobId) {
  app.job = await action('detail', { jobId })
  const j = app.job,
    m = j.fit
  const locked = [...complete, 'skipped', 'submitting', 'uncertain'].includes(j.status)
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
      '<details><summary>Sponsored job checklist</summary><p>The sponsor receives the public job ID and sends the posting text to OpenAI. No résumé or answers. Check the result yourself. It cannot change your application.</p><div id="brief">' +
      btn('brief', 'Generate checklist · up to $0.01') +
      '</div></details>'
  if (!locked) {
    if (m.blocked)
      html +=
        '<div class="notice">' +
        esc(m.blocked) +
        '</div>' +
        (j.manualOnly ? '' : btn('edit-profile', 'Edit profile', 'user'))
    if (m.checks.length || m.evidence?.length)
      html +=
        '<div class="well"><b>Check your fit</b>' +
        m.checks.map((c) => '<p>' + esc(c) + '</p>').join('') +
        (m.evidence || [])
          .slice(0, 2)
          .map((c) => '<p class="small">' + esc(c) + '</p>')
          .join('') +
        '</div>'
    if (j.review && !m.blocked) {
      html +=
        '<form class="stack" id="answers"><h3>' +
        (j.review.ask.length ? 'Questions for you' : 'Review this application') +
        '</h3><small>Use your exact details. Leave optional questions blank to omit them. Answers are only used for this job.</small>' +
        j.review.ask.map(ask).join('') +
        '<div class="well"><b>Form details</b>' +
        j.review.fill
          .map(
            (f) =>
              '<p class="small">' + esc(f.label) + ' · ' + esc(f.value ?? app.state.resume ?? '') + '</p>',
          )
          .join('') +
        '</div>' +
        check(
          'confirm',
          'I checked this posting, meet the requirements and authorize these answers for this role.',
          false,
          true,
        ) +
        '<button class="primary" type="submit">' +
        (live ? 'Approve & apply automatically' : 'Approve for the queue') +
        '</button></form>'
    } else if (!m.blocked) {
      html +=
        '<div class="note">Check the form first. This step sends no résumé or answers.</div>' +
        btn('inspect', j.status === 'manual' ? 'Check again' : 'Check application form', 'search', 'primary')
    }
  }
  html +=
    '<div class="actions">' +
    (!locked ? btn('skip', 'Skip job') : '') +
    (j.status === 'skipped' ? btn('restore', 'Restore') : '') +
    (!complete.includes(j.status) && !demo() && j.status !== 'submitting'
      ? btn('external', 'I applied elsewhere', '', 'link')
      : '') +
    '</div>'
  // Show the posting straight away while deciding. Tuck it away once there are questions to answer.
  const reading = groups.review(item) && !j.review
  html += `<details class="description" ${reading ? 'open' : ''}><summary>Job description</summary><div class="posting">${prose(j.description)}</div></details>`
  dialog('Job details', html, { sheet: true })
}
