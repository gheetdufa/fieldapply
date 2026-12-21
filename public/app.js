const $ = (s) => document.querySelector(s)
const page = $('#page'),
  modal = $('#dialog')
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const paths = {
  inbox: 'M3 14l3-9h12l3 9v5H3z M3 14h5l2 3h4l2-3h5',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l4 2',
  right: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  play: 'M6 4v16l13-8z',
  plus: 'M12 4v16M4 12h16',
  x: 'm6 6 12 12M6 18 18 6',
  check: 'm4 13 5 5L20 6',
  refresh: 'M21 11a9 9 0 1 0-2 7 M21 5v6h-6',
  pause: 'M8 5v14M16 5v14',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
}
const icon = (k) =>
  k
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[k] +
      '"/></svg>'
    : ''
const mark =
  '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="#85dcb1" d="M3 9 20 1l17 8-17 8zM3 15l17 8 17-8v7l-17 8-17-8z"/><path fill="#fff" d="M3 27l17 8 17-8v5l-17 8-17-8z"/></svg>'
const art =
  '<svg class="art" viewBox="0 0 222 171" aria-hidden="true"><circle cx="116" cy="85" r="78" fill="#c2e8d3"/><path d="M23 99q-17-52 66-64T201 64" fill="none" stroke="#377f64" stroke-dasharray="3 6"/><g transform="translate(36 32) rotate(-15 60 60)"><rect width="93" height="114" rx="9" fill="#7ebc9c" stroke="#154b3f" stroke-width="2"/></g><g transform="translate(81 15) rotate(8 50 68)"><rect width="99" height="130" rx="10" fill="#fffefa" stroke="#144f41" stroke-width="2"/><circle cx="24" cy="24" r="9" fill="#f8c276"/><path d="M42 21h35M42 28h22M16 51h67M16 64h55M16 77h62M16 90h31" stroke="#397661" stroke-width="4" stroke-linecap="round"/><path d="M17 110h24" stroke-width="5" stroke="#8ac5a5" stroke-linecap="round"/></g><circle cx="165" cy="122" r="27" fill="#09624f"/><path d="m153 123 8 8 17-19" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M35 15v18M26 24h18M201 60v14M194 67h14" fill="none" stroke="#125745" stroke-width="2.4"/></svg>'
const statuses = {
  new: 'Matched',
  blocked: 'On hold',
  qualify: 'Check fit',
  questions: 'Answer needed',
  ready: 'Ready',
  submitted: 'Submitted',
  uncertain: 'Verify receipt',
  manual: 'Finish manually',
  submitting: 'Sending',
  external: 'Applied by you',
  skipped: 'Skipped',
}
const attention = ['questions', 'qualify', 'uncertain', 'manual'],
  complete = ['submitted', 'external']
let state,
  id = '',
  tab = 'inbox',
  filter = 'all',
  limit = 40,
  working = false,
  job = null,
  toastTimer
const demo = () => id === 'demo'
const stamp = (s) => new Date(s).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
const btn = (act, label, k = '', cls = '', item = '') =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  act +
  '" data-id="' +
  esc(item) +
  '">' +
  icon(k) +
  esc(label) +
  '</button>'
const pill = (status) =>
  '<span class="pill ' +
  status +
  '">' +
  (demo() && status === 'submitted' ? 'Simulated' : statuses[status]) +
  '</span>'
const options = (choices, val) =>
  Object.entries(choices)
    .map(
      ([k, v]) =>
        '<option value="' + esc(k) + '" ' + (k === val ? 'selected' : '') + '>' + esc(v) + '</option>',
    )
    .join('')
const check = (name, txt, selected = false, required = false) =>
  '<label class="check"><input type="checkbox" name="' +
  name +
  '" ' +
  (selected ? 'checked ' : '') +
  (required ? 'required' : '') +
  '>' +
  esc(txt) +
  '</label>'
function alertUser(msg, error = false) {
  if (error && modal.open) {
    const box = $('#modalError')
    box.textContent = msg
    box.hidden = false
    box.scrollIntoView({ block: 'nearest' })
    return
  }
  const box = $('#toast')
  box.textContent = msg
  box.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (box.hidden = true), error ? 8000 : 3600)
}
function dialog(title, html) {
  modal.innerHTML =
    '<div class="row"><h3>' +
    esc(title) +
    '</h3><button type="button" class="link" data-act="close" aria-label="Close">' +
    icon('x') +
    '</button></div><div class="pad stack"><div id="modalError" class="error" hidden></div>' +
    html +
    '</div>'
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
async function request(path, body) {
  const res = await fetch(path, {
    headers: { 'X-FieldApply': $('meta[name=fieldapply]').content, 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Please reload the page.')
  return result
}
const action = (op, data = {}) => request('/action', { op, id, ...data })
async function reload(render = true) {
  state = await request('/state?id=' + encodeURIComponent(id))
  id = state.id
  if (render) draw()
}
function status() {
  const any = state.armed,
    here = any === id
  $('#status').innerHTML =
    (any
      ? '<div class="notice row"><b>Live applications on · ' +
        esc(state.profiles.find((p) => p.id === any)?.label) +
        '</b>' +
        btn('pause', 'Pause now', 'pause') +
        '</div>'
      : '') +
    (working || state.busy ? '<div class="note">' + esc(state.progress || 'Working…') + '</div>' : '')
}
function draw() {
  $('#side').innerHTML =
    '<div class="brand">' +
    mark +
    'FieldApply</div><button class="profile" data-act="profiles">' +
    icon('user') +
    '<span>' +
    esc(state.label) +
    '</span>' +
    icon('down') +
    '</button><div class="eyebrow">Workspace</div>' +
    [
      ['inbox', 'Applications', 'inbox'],
      ['profile', 'Profile & search', 'user'],
      ['history', 'History', 'clock'],
    ]
      .map(([k, label, i]) => btn(k, label, i, k === tab ? 'active' : ''))
      .join('') +
    '<div class="eyebrow">Learn</div>' +
    btn(demo() ? 'exit' : 'demo', demo() ? 'Exit practice' : 'Practice run', 'play', 'try') +
    '<footer><b>' +
    icon('lock') +
    ' Stored on this Mac</b>No API keys or subscriptions. Close the server to stop automation.</footer>'
  status()
  if (tab === 'profile' && !demo()) profile()
  else if (tab === 'history') history()
  else inbox()
}
const heading = (title, actions = '') =>
  '<header class="heading"><div><div class="eyebrow">' +
  esc(demo() ? 'Practice · No real applications' : state.presets[state.profile.field].name) +
  '</div><h1>' +
  esc(title) +
  '</h1></div><div class="actions">' +
  actions +
  '</div></header>'
function inbox() {
  const jobs = state.jobs,
    setup = state.missing.length > 0,
    searched = !!state.refreshed,
    armed = state.armed === id
  const total = (s) => jobs.filter((j) => s.includes(j.status)).length
  let html = heading(
    'Applications',
    demo()
      ? btn('exit', 'Return to my search', 'right')
      : btn('refresh', 'Find jobs', 'refresh', !searched && !setup ? 'primary' : '') +
          (armed
            ? btn('run', 'Run now', 'play', 'primary')
            : !setup
              ? btn('enable', 'Enable auto-apply', 'play', 'primary')
              : ''),
  )
  if (demo())
    html +=
      '<div class="hero"><div><h2>See a practice run</h2><p>Four fictional roles and a sample résumé. Watch one form submit, two stop for answers and one ask for a human check. No data leaves this Mac.</p><div class="actions">' +
      btn('run', 'Run simulation', 'play', 'primary') +
      btn('reset', 'Reset') +
      '</div></div>' +
      art +
      '</div>'
  else if (setup || !searched)
    html +=
      '<div class="hero"><div><h2>' +
      (setup ? 'Start your job search' : 'Your profile is ready') +
      '</h2><p>' +
      (setup
        ? 'Choose your field, add your résumé and tell FieldApply what to look for. It pauses for questions only you can answer.'
        : 'Search employer boards for matches. You control when real applications can go out.') +
      '</p><div class="actions">' +
      btn(
        setup ? 'profile' : 'refresh',
        setup ? 'Set up profile' : 'Find matches',
        setup ? 'right' : 'search',
        'primary',
      ) +
      btn('demo', 'Try a practice run', 'play') +
      '</div></div>' +
      art +
      '</div>'
  else
    html +=
      '<div class="row panel"><div><b>' +
      (armed ? 'Automatic applications on' : 'Automatic applications off') +
      '</b><p class="small">' +
      state.attempts +
      ' of ' +
      state.profile.daily +
      ' attempts today · Checked ' +
      stamp(state.refreshed) +
      '</p></div>' +
      btn('boards', 'Board coverage', 'down') +
      '</div>'
  if (!demo() && setup && searched)
    html += '<div class="notice">To enable auto-apply, add ' + esc(state.missing.join(', ')) + '.</div><br>'
  if (!demo() && state.stats.some((s) => s.error))
    html +=
      '<div class="notice row">Some employer boards did not respond.' +
      btn('boards', 'View details') +
      '</div><br>'
  if (!jobs.length && !searched && !demo()) {
    html +=
      '<div class="panel pad stack"><h2>How it works</h2>' +
      [
        ['Find relevant roles', 'Search public employer boards by title, location and workplace.'],
        [
          'Check the details',
          'Review requirements and answer unfamiliar questions. No credentials are guessed.',
        ],
        [
          'Apply automatically',
          'Choose a daily limit. FieldApply submits supported forms and records the result.',
        ],
      ]
        .map(
          ([t, p], i) =>
            '<div class="actions"><span class="tile">0' +
            (i + 1) +
            '</span><div><h3>' +
            t +
            '</h3><p class="small">' +
            p +
            '</p></div></div>',
        )
        .join('') +
      '</div>'
    page.innerHTML = html
    return
  }
  html +=
    '<div class="metrics">' +
    [
      ['Matches', total(['new', 'qualify', 'questions', 'ready', 'manual'])],
      ['Needs you', total(attention)],
      ['Ready', total(['ready'])],
      [demo() ? 'Simulated' : 'Applied', total(complete)],
    ]
      .map(([k, n]) => '<div>' + k + '<strong>' + n + '</strong></div>')
      .join('') +
    '</div>'
  const visible = jobs.filter((j) =>
    filter === 'all'
      ? j.status !== 'skipped'
      : filter === 'attention'
        ? attention.includes(j.status)
        : filter === 'complete'
          ? complete.includes(j.status)
          : j.status === filter,
  )
  html +=
    '<div class="panel"><div class="tabs">' +
    Object.entries({
      all: 'All roles',
      attention: 'Needs you',
      ready: 'Ready',
      complete: 'Applied',
      blocked: 'On hold',
      skipped: 'Skipped',
    })
      .map(([k, v]) => btn('filter', v, '', k === filter ? 'active' : '', k))
      .join('') +
    '</div>'
  html +=
    visible
      .slice(0, limit)
      .map(
        (j) =>
          '<button class="item" data-act="detail" data-id="' +
          esc(j.id) +
          '"><span class="tile">' +
          esc(j.company.slice(0, 1).toUpperCase()) +
          '</span><span class="body"><b>' +
          esc(j.title) +
          '</b><small>' +
          esc([j.company, j.location, j.mode].filter(Boolean).join(' · ')) +
          '</small></span>' +
          pill(j.status) +
          icon('right') +
          '</button>',
      )
      .join('') ||
    '<div class="empty"><h3>No roles here yet</h3><p>Try another filter or adjust your search.</p></div>'
  if (visible.length > limit)
    html +=
      '<div class="row">' +
      btn('more', 'Show more · ' + (visible.length - limit) + ' left', 'down', 'link') +
      '</div>'
  page.innerHTML = html + '</div>'
}
function history() {
  page.innerHTML =
    heading('History') +
    '<div class="panel">' +
    (state.history
      .map(
        (e) =>
          '<div class="item"><div class="body"><b>' +
          esc(e.title) +
          '</b><small>' +
          esc(e.company) +
          ' · ' +
          stamp(e.time) +
          '</small>' +
          (e.note ? '<p class="small">' + esc(e.note) + '</p>' : '') +
          (e.fields
            ? '<details><summary>Answers at submission</summary>' +
              e.fields.map((f) => '<p>' + esc(f.label) + ' — ' + esc(f.value) + '</p>').join('') +
              '</details>'
            : '') +
          '</div>' +
          (e.attempt ? '<span class="pill">Attempt</span>' : pill(e.status)) +
          '</div>',
      )
      .join('') || '<div class="empty">Checks and application receipts will appear here.</div>') +
    '</div>'
}
function license(c = {}) {
  return (
    '<div class="license stack"><div class="grid"><label>Exact license type<input name="type" value="' +
    esc(c.type) +
    '" placeholder="e.g. LCSW" required></label><label>Issuing state<select name="state" required>' +
    options({ '': 'Select', ...state.states }, c.state) +
    '</select></label><label>Expires<input type="date" name="expires" value="' +
    esc(c.expires) +
    '" required></label></div>' +
    check('active', 'Active and in good standing', c.active) +
    check('independent', 'Licensed to practice independently', c.independent) +
    btn('remove', 'Remove license', '', 'link danger') +
    '</div>'
  )
}
function profile() {
  const p = state.profile
  const input = (key, title, type = 'text', placeholder = '') =>
    '<label>' +
    title +
    '<input name="' +
    key +
    '" type="' +
    type +
    '" value="' +
    esc(key === 'label' ? state.label : p[key]) +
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
    '<form id="setup"><div class="panel form-section"><h2>Search preferences</h2><p>Choose a field to load suggested titles and employer boards. Edit them to suit your search.</p><div class="grid">' +
    input('label', 'Profile name') +
    select('field', 'Field', Object.fromEntries(Object.entries(state.presets).map(([k, v]) => [k, v.name]))) +
    area('titles', 'Job titles or phrases, separated by commas', 3) +
    input('locations', 'Locations, optional', 'text', 'Cities or states, separated by commas') +
    select('workMode', 'Workplace', {
      Any: 'Any arrangement',
      Remote: 'Remote',
      Hybrid: 'Hybrid',
      'On-site': 'On-site',
    }) +
    area('exclude', 'Exclude titles containing', 2) +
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
    (state.resume
      ? '<div class="span">' + check('removeResume', 'Remove current file · ' + state.resume) + '</div>'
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
    '<div class="panel form-section"><h2>Employer boards</h2><p>One Greenhouse, Lever or Ashby board or job URL per line. A job URL searches that employer’s board. Workday and sign-in portals are manual.</p><div class="grid">' +
    area('boards', 'Boards to check', 7) +
    '<label>Daily submission limit<input name="daily" type="number" min="1" max="20" required value="' +
    p.daily +
    '"></label></div></div>' +
    '<div class="row form-footer"><small>Saving pauses automation. Edits clear open approvals.</small><div class="actions"><button type="submit">Save profile</button><button class="primary" type="submit" value="search">Save & find jobs</button></div></div></form>'
  setLicense()
}
function setLicense() {
  const f = $('#setup').elements
  f.licenseRequired.disabled = f.field.value === 'clinical'
  if (f.licenseRequired.disabled) f.licenseRequired.checked = true
}

function ask(f, i) {
  const label = esc(f.label) + (f.required ? ' *' : ' (optional)')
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
async function detail(jobId) {
  job = await action('detail', { jobId })
  const j = job,
    m = j.fit
  const locked = [...complete, 'skipped', 'submitting', 'uncertain'].includes(j.status)
  const live = state.armed === id
  let html =
    '<div><div class="eyebrow">' +
    esc(j.company) +
    ' · ' +
    esc(j.kind) +
    '</div><h2>' +
    esc(j.title) +
    '</h2><p>' +
    esc([j.location, m.mode].filter(Boolean).join(' · ')) +
    '</p></div>'
  if (!demo())
    html +=
      '<a href="' + esc(j.url) + '" target="_blank" rel="noopener noreferrer">Open the original posting ↗</a>'
  html +=
    '<details><summary>Full job description</summary><p>' +
    esc(j.description.split(' • ').join('\n')) +
    '</p></details>'
  if (j.note) html += '<div class="notice">' + esc(j.note) + '</div>'
  if (!locked) {
    if (m.blocked)
      html += '<div class="notice">' + esc(m.blocked) + '</div>' + btn('edit-profile', 'Edit profile', 'user')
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
            (f) => '<p class="small">' + esc(f.label) + ' · ' + esc(f.value ?? state.resume ?? '') + '</p>',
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
  dialog('Job details', html)
}
function profiles() {
  dialog(
    'Applicant profiles',
    state.profiles
      .map(
        (a) =>
          '<button class="item" data-act="switch" data-id="' +
          a.id +
          '"><span class="body">' +
          esc(a.label) +
          '</span>' +
          icon(id === a.id ? 'check' : 'right') +
          '</button>',
      )
      .join('') +
      '<form id="create" class="stack"><label>New profile name<input required name="name" placeholder="Applicant or search name"></label><button class="primary" type="submit">Create separate profile</button></form><small>Profiles keep résumés, answers and queues separate. Anyone with access to this Mac account can read them.</small>' +
      btn('demo', 'Practice with sample data', 'play'),
  )
}
function enable() {
  dialog(
    'Enable automatic applications',
    '<div class="notice"><b>Real applications will be sent</b><p>FieldApply will search now and hourly while the server runs. It processes the queue every five minutes, even when this tab is closed.</p></div>' +
      '<div class="well"><h3>' +
      esc(state.profile.first + ' ' + state.profile.last) +
      '</h3><p>' +
      esc(state.resume) +
      ' · Up to ' +
      state.profile.daily +
      ' attempts per day</p><p>' +
      esc(state.profile.titles) +
      '</p><p>' +
      esc(state.profile.locations || 'All locations') +
      ' · ' +
      esc(state.profile.workMode) +
      '</p></div>' +
      '<p>Approved roles and matches that pass your filters may go out without any further review. Forms may receive your PDF before the final click. Use only employers where automated applications are permitted.</p>' +
      '<form id="enable" class="stack"><label>Type APPLY to authorize this session<input required autocomplete="off" pattern="APPLY" name="confirm"></label><button class="primary">Enable & run</button></form>',
  )
}
async function mutate(op, body = {}, after) {
  const result = await action(op, body)
  if (result.id) id = result.id
  await reload()
  if (after) await after()
}
async function switchTo(which) {
  modal.close()
  id = which
  tab = 'inbox'
  filter = 'all'
  limit = 40
  await reload()
  window.scrollTo(0, 0)
}
async function run(fn) {
  if (working) return
  working = true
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
    working = false
    clearInterval(timer)
    status()
  }
}
const jobData = () => ({ jobId: job.id, token: job.token })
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
  if (working) return
  if (['profile', 'inbox', 'history'].includes(act)) {
    if (act === 'profile' && demo()) return profiles()
    tab = act
    draw()
    window.scrollTo(0, 0)
    return
  }
  switch (act) {
    case 'profiles':
      return profiles()
    case 'edit-profile':
      modal.close()
      tab = 'profile'
      draw()
      return
    case 'enable':
      return enable()
    case 'license':
      return $('#licenses').insertAdjacentHTML('beforeend', license())
    case 'remove':
      return button.closest('.license').remove()
    case 'filter':
      filter = key
      limit = 40
      return inbox()
    case 'more':
      limit += 40
      return inbox()
    case 'boards':
      return dialog(
        'Board coverage',
        state.stats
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
      case 'demo':
        return switchTo('demo')
      case 'switch':
        return switchTo(key)
      case 'exit':
        return switchTo(state.profiles[0].id)
      case 'reset':
        filter = 'all'
        return mutate('reset')
      case 'detail':
        return detail(key)
      case 'inspect':
        return mutate('inspect', jobData(), () => detail(job.id))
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
  const preset = state.presets[f.field.value]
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
    if (form.id === 'create') {
      await mutate('create', { label: values.get('name') })
      modal.close()
      tab = 'profile'
      draw()
      return
    }
    if (form.id === 'enable') {
      modal.close()
      await mutate('arm', { confirm: values.get('confirm'), version: state.version })
      return
    }
    if (form.id === 'setup') {
      const p = { ...state.profile }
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
      tab = 'inbox'
      filter = 'all'
      await reload()
      window.scrollTo(0, 0)
      if (e.submitter?.value === 'search') await mutate('refresh')
      return alertUser(
        state.missing.length
          ? 'Saved. Add ' + state.missing.join(', ') + ' to enable auto-apply.'
          : 'Profile saved.',
      )
    }
    if (form.id === 'answers') {
      const answers = {}
      job.review.ask.forEach(
        (q, i) => (answers[q.key] = q.multiple ? values.getAll('a' + i) : values.get('a' + i)),
      )
      const data = {
        ...jobData(),
        signature: job.review.signature,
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
  if (!working && tab !== 'profile' && !modal.open && (state.armed || state.busy)) {
    try {
      await reload()
    } catch {
      alertUser('Server disconnected. Reopen FieldApply.', true)
    }
  }
}, 8000)
