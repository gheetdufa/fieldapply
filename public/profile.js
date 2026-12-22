import { $, btn, check, esc, options } from './html.js'
import { heading, page } from './shell.js'
import { app } from './store.js'
import { showTokens, tokenField } from './tokens.js'

export function license(c = {}) {
  return (
    '<div class="license stack"><div class="grid"><label>Exact license type<input name="type" value="' +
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
export function profile() {
  const p = app.state.profile
  const input = (key, title, type = 'text', placeholder = '') =>
    '<label>' +
    title +
    '<input name="' +
    key +
    '" type="' +
    type +
    '" value="' +
    esc(key === 'label' ? app.state.label : p[key]) +
    '" placeholder="' +
    esc(placeholder) +
    '"></label>'
  const area = (key, title, rows) =>
    '<label class="span">' +
    title +
    '<textarea name="' +
    key +
    '" rows="' +
    rows +
    '">' +
    esc(p[key]) +
    '</textarea></label>'
  const select = (key, title, choices) =>
    '<label>' + title + '<select name="' + key + '">' + options(choices, p[key]) + '</select></label>'
  page.innerHTML =
    heading('Profile & search', btn('profiles', 'Switch profile', 'user')) +
    '<form id="setup"><div class="panel form-section"><h2>Search preferences</h2><p>Choose a field to load editable titles and employer boards. A single * includes all titles and requires review for each job.</p><div class="grid">' +
    input('label', 'Profile name') +
    select(
      'field',
      'Field',
      Object.fromEntries(Object.entries(app.state.presets).map(([k, v]) => [k, v.name])),
    ) +
    `<div class="span">${tokenField({ name: 'titles', title: 'Job titles', value: p.titles, hint: 'Press Enter after each one. A posting matches when its title contains any of these.', placeholder: 'Add a title' })}</div>` +
    tokenField({
      name: 'locations',
      title: 'Locations',
      value: p.locations,
      optional: true,
      placeholder: 'Add a city or state',
    }) +
    select('workMode', 'Workplace', {
      Any: 'Any arrangement',
      Remote: 'Remote',
      Hybrid: 'Hybrid',
      'On-site': 'On-site',
    }) +
    `<div class="span">${tokenField({ name: 'exclude', title: 'Skip titles containing', value: p.exclude, optional: true, placeholder: 'Add a word, like manager' })}</div>` +
    '</div></div>' +
    '<div class="panel form-section"><h2>Your application</h2><p>Use only your own information. The PDF is submitted as provided.</p><div class="grid">' +
    input('first', 'First name') +
    input('last', 'Last name') +
    input('email', 'Email', 'email') +
    input('phone', 'Phone', 'tel') +
    input('city', 'City') +
    input('residence', 'State of residence') +
    input('country', 'Country of residence') +
    input('linkedin', 'LinkedIn URL, optional', 'url') +
    '<label class="span">Résumé · PDF up to 5 MB<input type="file" name="pdf" accept="application/pdf"></label>' +
    (app.state.resume
      ? '<div class="span">' + check('removeResume', 'Remove current file · ' + app.state.resume) + '</div>'
      : '') +
    '</div></div>' +
    '<div class="panel form-section"><h2>Licenses</h2><p>Use the exact designation for each jurisdiction. A residential address does not count as a license. Clinical social work requires a current, independent license.</p><div class="stack">' +
    check('licenseRequired', 'Require an active license to apply', p.licenseRequired) +
    '<div class="stack" id="licenses">' +
    p.credentials.map(license).join('') +
    '</div><div>' +
    btn('license', 'Add license', 'plus') +
    '</div>' +
    check(
      'allowExact',
      'Allow regulated roles to proceed without a separate fit review when license and state match a clear requirement. Unanswered screening questions still pause.',
      p.allowExact,
    ) +
    '</div></div>' +
    '<div class="panel form-section"><h2>Employer boards</h2><p>FieldApply reads boards on Greenhouse, Lever, Ashby, Recruitee and SmartRecruiters. You finish SmartRecruiters applications on their site. For any other site, add the job’s own link from the Jobs page.</p><div class="grid">' +
    `<div class="span">${tokenField({ name: 'boards', title: 'Employers', kind: 'boards', value: p.boards, hint: 'Paste the link to a company’s job board. Up to 30.', placeholder: 'boards.greenhouse.io/company' })}</div>` +
    '<label>Daily submission limit<input name="daily" type="number" min="1" max="20" required value="' +
    p.daily +
    '"></label></div></div>' +
    '<div class="row form-footer"><small>Saving pauses automation. Edits clear open approvals.</small><div class="actions"><button type="submit">Save profile</button><button class="primary" type="submit" value="search">Save & find jobs</button></div></div></form>'
  document.querySelectorAll('#setup [data-tokens] textarea').forEach(showTokens)
  setLicense()
}
export function setLicense() {
  const f = $('#setup').elements
  f.licenseRequired.disabled = f.field.value === 'clinical'
  if (f.licenseRequired.disabled) f.licenseRequired.checked = true
}
