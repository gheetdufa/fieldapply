import { $, btn, check, esc, options } from './html.js'
import { icon } from './icons.js'
import { setupSteps } from './next.js'
import { footer, heading, page } from './shell.js'
import { app } from './store.js'
import { showTokens, tokenField } from './tokens.js'

export function license(c = {}, issue = '') {
  return (
    '<div class="license stack">' +
    (issue
      ? `<p class="hint danger">This license ${esc(issue)}. It doesn’t count until that’s fixed.</p>`
      : '') +
    '<div class="grid"><label>Exact license type<input name="type" value="' +
    esc(c.type) +
    '" placeholder="e.g. LCSW" required></label><label>Issuing state<select name="state" required>' +
    options({ '': 'Select', ...app.state.states }, c.state) +
    '</select></label><label>Expires<input type="date" name="expires" value="' +
    esc(c.expires) +
    '" required></label></div>' +
    check('active', 'Active and in good standing', c.active) +
    check('independent', 'Licensed to practice independently', c.independent) +
    btn('remove', 'Remove license', '', 'link danger') +
    '</div>'
  )
}
const sections = [
  ['search', 'What you’re looking for'],
  ['employers', 'Employers to check'],
  ['about', 'About you'],
  ['resume', 'Résumé'],
  ['licenses', 'Licenses'],
  ['limits', 'Auto-apply limits'],
]
export function profile() {
  const p = app.state.profile
  const input = (key, title, attrs = '', hint = '') =>
    `<label><span>${title}</span>${hint ? `<span class="hint">${hint}</span>` : ''}<input name="${key}" value="${esc(key === 'label' ? app.state.label : p[key])}" ${attrs}></label>`
  const optional = ' <span class="optional">Optional</span>'
  const open = Object.fromEntries(setupSteps(app.state).map((step) => [step.section, !step.done]))
  const part = (key, intro, body) =>
    `<section class="part" id="section-${key}" aria-labelledby="title-${key}"><header><h2 id="title-${key}">${sections.find(([k]) => k === key)[1]}</h2><p>${intro}</p></header>${body}</section>`
  page.innerHTML =
    heading('Profile & search', btn('profiles', 'Switch profile', 'user')) +
    `<div class="settings"><nav class="toc" aria-label="Profile sections">${sections
      .map(
        ([key, name]) =>
          `<button type="button" data-act="jump" data-id="${key}">${open[key] ? '<i class="todo"></i>' : icon('check')}${name}${open[key] ? '<span class="sr"> (not finished)</span>' : ''}</button>`,
      )
      .join('')}</nav><form id="setup">` +
    part(
      'search',
      'Pick a field to load common titles and employers for it. Change anything you like.',
      `<div class="grid"><label>Field<select name="field">${options(
        Object.fromEntries(Object.entries(app.state.presets).map(([k, v]) => [k, v.name])),
        p.field,
      )}</select></label><label>Workplace<select name="workMode">${options(
        {
          Any: 'Remote, hybrid or on-site',
          Remote: 'Remote only',
          Hybrid: 'Hybrid only',
          'On-site': 'On-site only',
        },
        p.workMode,
      )}</select></label>
      <div class="span">${tokenField({ name: 'titles', title: 'Job titles', value: p.titles, hint: 'Press Enter after each one. A posting matches when its title contains any of these.', placeholder: 'Add a title' })}</div>
      <div class="span">${tokenField({ name: 'locations', title: 'Locations', value: p.locations, optional: true, hint: 'Press Enter after each one.', placeholder: 'Austin, TX' })}</div>
      <div class="span">${tokenField({ name: 'exclude', title: 'Skip titles containing', value: p.exclude, optional: true, placeholder: 'Add a word, like manager' })}</div></div>`,
    ) +
    part(
      'employers',
      'FieldApply reads boards on Greenhouse, Lever, Ashby, Recruitee and SmartRecruiters. You finish Ashby and SmartRecruiters applications on their site. For any other site, add the job’s own link from the Jobs page.',
      tokenField({
        name: 'boards',
        title: 'Employers',
        kind: 'boards',
        value: p.boards,
        hint: 'Paste the link to a company’s job board. Up to 30.',
        placeholder: 'boards.greenhouse.io/company',
      }),
    ) +
    part(
      'about',
      'These details fill in matching boxes on application forms. Enter them exactly as you want employers to see them.',
      `<div class="grid">${input('first', 'First name', 'autocomplete="given-name"')}${input('last', 'Last name', 'autocomplete="family-name"')}
      <div class="span">${input('full', 'Full name as you write it' + optional, 'autocomplete="name" maxlength="120"', 'Only if it isn’t simply the two above. With a single name, enter it here and in the first box.')}</div>
      ${input('email', 'Email', 'type="email" autocomplete="email"')}${input('phone', 'Phone', 'type="tel" autocomplete="tel"')}
      ${input('city', 'City' + optional, 'autocomplete="address-level2"')}${input('residence', 'State' + optional, 'autocomplete="address-level1"')}
      ${input('country', 'Country' + optional, 'autocomplete="country-name"')}${input('linkedin', 'LinkedIn' + optional, 'type="url" placeholder="https://linkedin.com/in/you"')}
      ${input('label', 'Profile name', 'required maxlength="60"', 'Only you see this. It helps when you keep more than one search.')}</div>`,
    ) +
    part(
      'resume',
      'Employers receive this file as it is, named Resume.pdf. FieldApply doesn’t rewrite it.',
      `<label class="drop"><input type="file" name="pdf" accept="application/pdf">${icon('file')}<span><b id="pdfName">${
        app.state.resume ? esc(app.state.resume) : 'Drop your résumé here'
      }</b><span class="hint" id="pdfHint" role="status">${
        app.state.resume
          ? 'In use now. Drop a new PDF here or click to replace it.'
          : 'Or click to choose a file. PDF, up to 5 MB.'
      }</span></span></label>${app.state.resume ? check('removeResume', 'Remove this file when I save') : ''}`,
    ) +
    part(
      'licenses',
      'Only needed for work that requires one. Enter each license exactly as issued. Where you live doesn’t count as a license.',
      `${check('licenseRequired', 'Only apply when I hold an active license', p.licenseRequired)}<div class="stack" id="licenses">${p.credentials
        .map((c, i) => license(c, app.state.licenses?.[i]))
        .join('')}</div><div>${btn('license', 'Add license', 'plus')}</div>${check(
        'allowExact',
        'Skip the separate fit review when my license and state clearly match what the posting requires. New screening questions still wait for me.',
        p.allowExact,
      )}`,
    ) +
    part(
      'limits',
      'A cap on how many applications can go out each day, even with auto-apply on.',
      `<label class="short">Applications per day<input name="daily" type="number" min="1" max="20" required value="${p.daily}"></label>`,
    ) +
    '<div class="savebar"><small id="saveNote">Everything is saved.</small><button type="submit">Save profile</button><button class="primary" type="submit" value="search">Save & find jobs</button></div></form></div>' +
    footer()
  document.querySelectorAll('#setup [data-tokens] textarea').forEach(showTokens)
  app.field = p.field
  setLicense()
  settle()
  page.dataset.screen = 'profile'
}
export function setLicense() {
  const f = $('#setup').elements
  f.licenseRequired.disabled = f.field.value === 'clinical'
  if (f.licenseRequired.disabled) f.licenseRequired.checked = true
}
export function jump(key) {
  const part = $('#section-' + key)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  part.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  // Licenses start with the button that adds one while there are none.
  const first =
    key === 'licenses' && !part.querySelector('.license')
      ? '[data-act=license]'
      : 'input:not([type=hidden]), select'
  // Land on the detail that is still missing, if there is one.
  const empty = [...part.querySelectorAll('[name=first], [name=last], [name=email], [name=phone]')].find(
    (input) => !input.value.trim(),
  )
  ;(empty || part.querySelector(first))?.focus({ preventScroll: true })
}
export async function picked(input) {
  const [file] = input.files
  // The name and type can say PDF while the contents don't.
  const start = file
    ? await file
        .slice(0, 5)
        .text()
        .catch(() => '')
    : ''
  if (input.files[0] !== file) return
  const mb = file ? file.size / 1024 / 1024 : 0
  const bad =
    file &&
    (file.type !== 'application/pdf'
      ? 'That isn’t a PDF. Save it as a PDF and try again.'
      : start !== '%PDF-'
        ? 'That file is empty or damaged. Export the PDF again.'
        : mb > 5
          ? 'That file is over 5 MB. Export a smaller PDF.'
          : '')
  if (bad) input.value = ''
  const { resume } = app.state
  const { removeResume } = input.form.elements
  if (file && !bad && removeResume) removeResume.checked = false
  $('#pdfName').textContent = file && !bad ? file.name : resume || 'Drop your résumé here'
  $('#pdfHint').textContent = bad
    ? `“${file.name}” wasn’t added. ${bad}${resume ? ` “${resume}” stays in use.` : ''}`
    : file
      ? 'Ready. It’s added when you save.'
      : resume
        ? 'In use now. Drop a new PDF here or click to replace it.'
        : 'Or click to choose a file. PDF, up to 5 MB.'
  $('#pdfHint').classList.toggle('danger', !!bad)
}
export async function readPdf(form) {
  const [pdf] = form.elements.pdf.files
  if (!pdf) return undefined
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(Error('That file couldn’t be read. Choose it again.'))
    reader.readAsDataURL(pdf)
  })
  return { data, name: pdf.name }
}
// Everything the form holds, in the shape the server stores.
function read() {
  const f = $('#setup').elements
  const kept = app.state.profile
  const profile = {}
  // The full name is only stored when it differs from the first and last name.
  for (const [k, v] of Object.entries({ full: '', ...kept }))
    if (f[k] && typeof v === 'string') profile[k] = f[k].value
  profile.daily = f.daily.value
  profile.licenseRequired = f.licenseRequired.checked
  profile.allowExact = f.allowExact.checked
  profile.credentials = [...document.querySelectorAll('#setup .license')].map((row) => {
    const field = (k) => row.querySelector(`[name="${k}"]`)
    return {
      type: field('type').value,
      state: field('state').value,
      expires: field('expires').value,
      active: field('active').checked,
      independent: field('independent').checked,
    }
  })
  return { profile, label: f.label.value }
}
// The person's own changes, laid over the profile as it is saved right now.
export function edits({ profile, label }) {
  const now = read()
  const changed = Object.entries(now.profile).filter(
    ([k, v]) => JSON.stringify(v) !== JSON.stringify(base.profile[k]),
  )
  return {
    profile: { ...profile, ...Object.fromEntries(changed) },
    label: now.label === base.label ? label : now.label,
  }
}
// Compare with what was loaded, so typing and undoing it doesn't leave a warning behind.
// Half-typed text in a chip box has no name, so it is counted separately.
const snapshot = () => {
  const form = $('#setup')
  return (
    form &&
    JSON.stringify([
      ...[...new FormData(form)].map(([k, v]) => [k, v instanceof File ? v.name : v]),
      ...[...form.querySelectorAll('[data-tokens] input')].map((input) => input.value.trim()),
    ])
  )
}
let loaded = '',
  base = null
export const unsaved = () => !!loaded && !!$('#setup') && snapshot() !== loaded
export function settle() {
  loaded = snapshot() || ''
  base = $('#setup') && read()
}
export function noteChanges() {
  const note = $('#saveNote')
  if (!note) return
  const dirty = unsaved()
  note.parentElement.classList.toggle('dirty', dirty)
  note.textContent = !dirty
    ? 'Everything is saved.'
    : app.state.armed === app.id
      ? 'Unsaved changes. Saving pauses auto-apply and clears unsent approvals.'
      : 'Unsaved changes. Saving clears approvals you haven’t sent.'
}
