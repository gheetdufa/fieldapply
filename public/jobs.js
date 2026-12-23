import { $, btn, esc, facts, options, tileFor } from './html.js'
import { fold } from './catalog.js' // Served from lib/catalog.mjs.
import { place } from './employers.js'
import { icon } from './icons.js'
import { morph, paint } from './morph.js'
import { nextStep, plural, setupSteps } from './next.js'
import { footer, heading, page } from './shell.js'
import { inGroup, pill } from './status.js'
import { app, demo, limitReached, live } from './store.js'
import { ago } from './time.js'
import { split } from './tokens.js'

export function inbox() {
  const { state } = app
  const searched = !!state.refreshed
  const list = searched || state.jobs.length
  const add = btn('add', 'Add a job link', 'plus')
  const [kind, html] = demo()
    ? ['practice', practice()]
    : state.fresh
      ? ['welcome', welcome()]
      : list
        ? [
            'desk',
            heading('Jobs', add + btn('refresh', 'Check for new jobs', 'refresh')) +
              `<div class="desk"><div class="feed">${suggestion()}${toolbar()}</div><aside class="rail" aria-label="Auto-apply and search">${automation()}${searchCard()}</aside></div>` +
              footer(),
          ]
        : ['begin', heading('Jobs', add) + begin() + footer()]
  paint(page, kind + ' ' + app.id, html)
  // These keep what the person typed or chose, so set them only when it changed elsewhere.
  const query = $('#query')
  if (query && query.value !== app.term) query.value = app.term
  if ($('#sort')) $('#sort').value = app.sort
}

// Saved a profile but never searched.
function begin() {
  const { missing } = app.state
  const [step] = setupSteps(app.state).filter((s) => !s.done)
  return `<section class="hero"><div><h2>${missing.length ? 'Your profile is saved' : 'Your search is ready'}</h2><p>${
    missing.length
      ? 'Find jobs now to see what matches. Before you can apply, ' +
        esc(step.label[0].toLowerCase() + step.label.slice(1)) +
        '.'
      : 'Find jobs to see your matches. Nothing is sent until you turn on auto-apply.'
  }</p><div class="actions">${btn('refresh', 'Find jobs', 'search', 'primary')}${missing.length ? btn('section', step.label, '', '', step.section) : ''}${btn('demo', 'Try a practice run', '', 'link')}</div></div><img src="/stamp.svg" alt=""></section>`
}
function practice() {
  const { jobs, history } = app.state
  const done = jobs.filter((j) => inGroup(j, 'complete')).length
  // The human check can't be finished in practice, so it doesn't count as work left.
  const open = jobs.some((j) => ['questions', 'new', 'qualify'].includes(j.status))
  const [title, text, main] = !history.length
    ? [
        'Watch FieldApply fill in four forms',
        'It uses a sample résumé on made-up employers. One should go through. The others stop to ask you something, like a real form would.',
        'run',
      ]
    : inGroupAny(jobs, 'ready')
      ? ['Your answers are in', 'Run it again to see the jobs you approved go out.', 'run']
      : open
        ? [
            `${done} of ${jobs.length} sent`,
            'The rest are waiting on you. Open one, answer it, approve it, then run again.',
            '',
          ]
        : [
            'That’s the whole practice run',
            `${plural(done, 'application')} went through. A form with a human check always stops, and with a real job you would finish that one yourself.`,
            'exit',
          ]
  return (
    heading('Practice') +
    `<section class="hero"><div><h2>${title}</h2><p>${text}</p><div class="actions">${main === 'exit' ? btn('exit', 'Start for real', '', 'primary') : btn('run', 'Run simulation', 'play', main ? 'primary' : '')}${history.length ? btn('reset', 'Start over', '', 'link') : ''}</div></div><img src="/stamp.svg" alt=""></section>` +
    (jobs.some((j) => j.status === 'questions') ? suggestion() : '') +
    toolbar() +
    footer()
  )
}
const inGroupAny = (jobs, key) => jobs.some((j) => inGroup(j, key))
function welcome() {
  const { state } = app
  return (
    `<section class="welcome"><h1>What work are you looking for?</h1>
      <p>Search real openings straight from employers. You don’t need an account or a résumé to look.</p>
      <form id="startSearch" class="finder"><label>Job title<input name="titles" maxlength="180" placeholder="Nurse, designer, accountant" autocomplete="off" list="titleIdeas"></label><label><span>Location <span class="optional">Optional</span></span><input name="locations" maxlength="180" placeholder="City or state"></label><label>Field<select name="field">${options(
        Object.fromEntries(
          Object.entries(state.presets)
            .filter(([k]) => k !== 'custom')
            .map(([k, v]) => [k, v.name]),
        ),
        'general',
      )}</select></label><button class="primary" type="submit">${icon('search')}Find jobs</button>
      <small>Separate titles with commas. Leave the title empty to see everything in a field.</small>
      <datalist id="titleIdeas">${[...new Set(Object.values(state.presets).flatMap((p) => split(p.titles)))]
        .filter((t) => t !== '*')
        .sort()
        .map((t) => `<option value="${esc(t)}">`)
        .join('')}</datalist></form>
      <div class="fields" role="group" aria-label="Or browse a field"><b>Or browse a field</b>${Object.entries(
        state.presets,
      )
        .filter(([k]) => !['general', 'custom'].includes(k))
        .map(([k, v]) => btn('browse', v.name, '', '', k))
        .join('')}</div>
    </section>
    <section class="how"><h2>How it works</h2><div class="trio">
      <article><div class="demo" aria-hidden="true"><p class="mini"><b>Care coordinator</b><span class="pill">New match</span></p><p class="mini"><b>Staff nurse</b><span class="pill">New match</span></p><p class="mini"><b>Clinic manager</b><span class="pill">New match</span></p></div>
        <h3>Find openings</h3><p>FieldApply reads employers’ own job boards and keeps the ones that match.</p></article>
      <article><div class="demo" aria-hidden="true"><p class="mini fill"><span>Name</span><b>Filled in</b></p><p class="mini fill"><span>Résumé</span><b>Filled in</b></p><p class="mini fill ask"><span>Are you licensed here?</span><b>Asks you</b></p></div>
        <h3>Answer only what’s left</h3><p>It fills in your contact details and résumé. Required questions it can’t answer come to you.</p></article>
      <article><div class="demo stamped" aria-hidden="true"><img src="/stamp.svg" alt=""></div>
        <h3>Send when you say so</h3><p>Nothing goes out until you turn on auto-apply. You set a daily limit and can pause any time.</p></article>
    </div></section>
    <section class="paths"><h2>Other ways to start</h2><div>
      <article>${icon('play')}<h3>Watch it work first</h3><p>Run four made-up jobs with a sample résumé. No employer is contacted.</p>${btn('demo', 'Try a practice run')}</article>
      <article>${icon('user')}<h3>Set up your details</h3><p>Add your résumé, employers and daily limit now, then search.</p>${btn('profile', 'Set up profile')}</article>
      <article>${icon('link')}<h3>Already have a job in mind?</h3><p>Paste its link and FieldApply will track it with the rest.</p>${btn('add', 'Add a job link')}</article>
    </div></section>` + footer()
  )
}
const checklist = (steps) =>
  `<div class="steps"><b>Before you can turn this on</b><ol>${steps
    .map(({ label, done, section }) =>
      done
        ? `<li class="done">${icon('check')}<span>${label}<span class="sr"> (done)</span></span></li>`
        : `<li><button type="button" class="link" data-act="section" data-id="${section}">${label}</button></li>`,
    )
    .join('')}</ol></div>`
function suggestion() {
  const step = nextStep(app.state)
  return `<section class="next ${step.kind}" data-key="next" aria-label="Next step"><div><h2>${esc(step.title)}</h2><p>${esc(step.body)}</p></div>${
    step.act ? btn(step.act, step.label, '', step.kind === 'attention' ? '' : 'primary', step.key || '') : ''
  }</section>`
}
function automation() {
  const { state } = app
  const on = live()
  const { daily } = state.profile
  const steps = setupSteps(state)
  const used = limitReached()
  return `<section class="card auto ${on ? 'on' : ''}" data-key="auto"><div class="row"><h3>Auto-apply</h3><span class="switch">${on ? 'On' : 'Off'}</span></div>
    <p>${on ? (used ? 'Waiting until tomorrow. Today’s limit is used up.' : 'Sending approved jobs and clear matches, up to your daily limit.') : 'Nothing is sent while this is off.'}</p>
    <div class="seeds" aria-hidden="true">${Array.from({ length: daily }, (_, i) => `<i class="${i < state.attempts ? 'used' : ''}"></i>`).join('')}</div>
    <small>${plural(state.attempts, 'application')} used today. Your limit is ${daily}.</small>
    ${steps.some((step) => !step.done) ? checklist(steps) : on ? `<div class="actions">${used ? btn('section', 'Change the limit', '', '', 'limits') : btn('run', 'Run now', 'play')}${btn('pause', 'Pause', 'pause')}</div>` : btn('enable', 'Turn on auto-apply', 'play', '')}</section>`
}
function searchCard() {
  const { profile, stats, refreshed, stale } = app.state
  const titles = split(profile.titles)
  const any = titles.includes('*')
  const failed = stats.filter((s) => s.error).length
  const where = split(profile.locations).join(', ') || 'Any location'
  return `<section class="card" data-key="search"><div class="row"><h3>Your search</h3>${btn('section', 'Edit', '', 'link', 'search')}</div>
    <p class="chips">${
      any
        ? '<span>Any title</span>'
        : titles
            .slice(0, 5)
            .map((t) => `<span>${esc(t)}</span>`)
            .join('') + (titles.length > 5 ? `<span>+${titles.length - 5} more</span>` : '')
    }</p>
    <p>${esc(where)} · ${profile.workMode === 'Any' ? 'Remote, hybrid or on-site' : esc(profile.workMode)}</p>
    ${
      refreshed
        ? `${stale ? '<p class="small"><b>You changed your search since the last check.</b> Check for new jobs to see what matches now.</p>' : ''}<p class="small">${plural(stats.length, 'employer')} checked ${ago(refreshed)}.${failed ? ` <span class="danger">${failed} did not respond.</span>` : ''}</p>${btn('boards', 'See employers', '', 'link flush')}`
        : '<p class="small">These employers haven’t been checked yet.</p>'
    }</section>`
}
function toolbar() {
  const names = {
    all: 'All',
    attention: 'Needs you',
    review: 'To review',
    ready: 'Ready',
    complete: demo() ? 'Simulated' : 'Sent',
    saved: 'Saved',
    blocked: 'On hold',
    closed: 'Closed',
    skipped: 'Skipped',
  }
  const tabs = Object.entries(names)
    .map(([key, name]) => [key, name, app.state.jobs.filter((j) => inGroup(j, key)).length])
    // Rare groups appear only when they hold something.
    .filter(([key, , n]) => n || key === app.filter || !['blocked', 'closed', 'skipped'].includes(key))
  return `<div class="tabs" role="group" aria-label="Show jobs">${tabs
    .map(
      ([key, name, n]) =>
        `<button type="button" data-act="filter" data-id="${key}" aria-pressed="${key === app.filter}" class="${key === app.filter ? 'active' : ''}">${name} <span class="count">${n}</span></button>`,
    )
    .join('')}</div>
    <div class="toolbar"><div class="search">${icon('search')}<input type="search" id="query" aria-label="Filter jobs" placeholder="Search by title, company or city" value="${esc(app.term)}"></div><label class="sort"><span class="sr">Sort jobs</span><select id="sort">${options({ match: 'Best match', newest: 'Newest', company: 'Company' }, app.sort)}</select></label></div><p class="sr" id="tally" role="status">${tally()}</p><div id="results">${found()}</div>`
}
// The order work happens in, so the top of the list is always the most useful part.
const sections = [
  ['attention', 'Needs you', 'Waiting on an answer or a check'],
  ['ready', 'Ready to send', 'Approved by you'],
  ['review', 'To review', ''],
  ['complete', 'Sent', ''],
  ['blocked', 'On hold', 'Ruled out by your profile or search'],
  ['closed', 'Closed', 'No longer taking applications'],
]
const nothing = {
  all: [
    'No matches yet',
    'Add more job titles, or remove a location to widen the search.',
    'section',
    'Edit your search',
  ],
  attention: ['Nothing needs you', 'Questions and handoffs from your applications show up here.'],
  review: [
    'Nothing left to review',
    'New matches land here each time employers are checked.',
    'refresh',
    'Check for new jobs',
  ],
  ready: ['Nothing approved yet', 'Open a job, check its form and approve it to line it up here.'],
  complete: ['Nothing sent yet', 'Submitted applications are kept here with their receipts.'],
  saved: ['Nothing saved yet', 'Use the bookmark on any job to keep it here.'],
}
function empty() {
  if (app.term.trim())
    return `<div class="empty"><h3>No jobs match “${esc(app.term.trim())}”</h3><p>Search looks at titles, companies, cities and workplace.</p>${btn('clear', 'Clear search')}</div>`
  const { stats, stale } = app.state
  const down = stats.length && stats.every((s) => s.error)
  const [title, text, act, label] =
    ['all', 'review'].includes(app.filter) && down
      ? [
          'No employer could be reached',
          'None of the job boards responded, so this isn’t about your search. Check your internet connection and try again.',
          'refresh',
          'Try again',
        ]
      : ['all', 'review'].includes(app.filter) && stale
        ? [
            'Your search changed',
            'These employers haven’t been checked for it yet.',
            'refresh',
            'Check for new jobs',
          ]
        : app.filter === 'all' && stats.length
          ? [
              'No matches yet',
              `${plural(stats.length, 'employer')} checked, and none of their openings fit. Add more job titles or employers, or remove a location to widen the search.`,
              'section',
              'Edit your search',
            ]
          : nothing[app.filter] || ['Nothing here', '']
  return `<div class="empty"><h3>${title}</h3><p>${text}</p>${act && !demo() ? btn(act, label, '', '', 'search') : ''}</div>`
}
const rank = (j) => sections.findIndex(([key]) => inGroup(j, key))
export function visibleJobs(group = app.filter) {
  const words = fold(app.term).split(/[\s,]+/)
  const visible = app.state.jobs.filter((j) => {
    if (!inGroup(j, group)) return false
    // Only what the row shows. Every word counts, in any order.
    const shown = fold([j.title, j.company, j.location, j.mode].join(' '))
    return words.every((word) => shown.includes(word))
  })
  if (app.sort === 'newest') visible.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
  if (app.sort === 'company') visible.sort((a, b) => a.company.localeCompare(b.company))
  if (group === 'all') visible.sort((a, b) => rank(a) - rank(b))
  return visible
}
const tally = () => plural(visibleJobs().length, 'job') + ' shown'
function found() {
  const visible = visibleJobs()
  const shown = visible.slice(0, app.limit)
  const list = (jobs) => '<div class="list">' + jobs.map(row).join('') + '</div>'
  return (
    (!shown.length
      ? empty()
      : app.filter === 'all'
        ? sections
            .map(([key, name, hint]) => [key, name, hint, shown.filter((j) => inGroup(j, key))])
            .filter(([, , , jobs]) => jobs.length)
            .map(
              ([key, name, hint, jobs]) =>
                `<section class="group" data-key="${key}"><header><h3>${name}</h3><small>${hint}</small></header>${list(jobs)}</section>`,
            )
            .join('')
        : list(shown)) +
    (visible.length > app.limit
      ? '<div class="more">' +
        btn('more', 'Show ' + Math.min(40, visible.length - app.limit) + ' more') +
        '</div>'
      : '')
  )
}
export function results() {
  $('#tally').textContent = tally()
  morph($('#results'), found())
}
function row(j) {
  // For something already sent, when that happened matters more than the posting's age.
  const when = j.acted ? (j.status === 'external' ? 'Marked ' : 'Sent ') + ago(j.acted) : ago(j.date)
  const about = facts(j.company, place(j), when)
  return `<div class="listing" data-key="${esc(j.id)}">
    <button type="button" class="open" data-act="detail" data-id="${esc(j.id)}">${tileFor(j.company)}<span class="body"><b>${esc(j.title)}</b><small>${about}</small></span>${pill(j)}</button>
    <button type="button" class="save ${j.saved ? 'selected' : ''}" aria-pressed="${j.saved}" aria-label="${j.saved ? 'Unsave' : 'Save'} ${esc(j.title)}" title="${j.saved ? 'Remove from saved' : 'Save for later'}" data-act="bookmark" data-id="${esc(j.id)}">${icon('save')}</button></div>`
}
