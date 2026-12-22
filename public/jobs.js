import { $, btn, esc, options } from './html.js'
import { place, tile } from './employers.js'
import { icon } from './icons.js'
import { heading, page } from './shell.js'
import { inGroup, pill } from './status.js'
import { app, demo } from './store.js'
import { ago, stamp } from './time.js'

export function inbox() {
  const setup = app.state.missing.length > 0,
    searched = !!app.state.refreshed,
    armed = app.state.armed === app.id
  let html = heading(
    'Jobs',
    demo()
      ? btn('exit', 'Return to my search', 'right')
      : btn('add', 'Add a job link', 'plus') +
          (app.state.fresh
            ? ''
            : btn(
                'refresh',
                searched ? 'Check for new jobs' : 'Find jobs',
                'refresh',
                setup ? 'primary' : '',
              )) +
          (armed
            ? btn('run', 'Run now', 'play', 'primary')
            : setup
              ? ''
              : btn('enable', 'Enable auto-apply', 'play', 'primary')),
  )
  if (demo()) {
    html += `<section class="hero compact"><div><h2>Try the application process</h2><p>Four fictional jobs, a sample résumé and real form controls. See which questions stop the queue. Everything stays on this device.</p>
      <div class="actions">${btn('run', 'Run simulation', 'play', 'primary')}${btn('reset', 'Reset')}</div></div><img class="stamp" src="/stamp.svg" alt=""></section>`
  } else if (app.state.fresh) {
    html += `<section class="hero">
      <div class="intro"><h2>Find your next role.</h2><p>Browse employer boards before you add a résumé. Choose a field or enter a job title to include related employers.</p></div>
      <img class="stamp" src="/stamp.svg" alt="">
      <form id="startSearch"><label>Field<select name="field">${options(
        Object.fromEntries(
          Object.entries(app.state.presets)
            .filter(([k]) => k !== 'custom')
            .map(([k, v]) => [k, v.name]),
        ),
        'general',
      )}</select></label><label>Job title<input name="titles" maxlength="180" placeholder="Any title in this field"></label><label>Location<input name="locations" maxlength="180" placeholder="Any location"></label><button class="primary" type="submit">${icon('search')}Find jobs</button></form>
    </section>
    <section class="guide"><h2>Get started</h2>
    <article><span>01</span><div><h3>Make it yours</h3><p>Add your résumé, choose employers and set a daily application limit.</p></div>${btn('profile', 'Set up profile', 'user')}</article>
    <article><span>02</span><div><h3>See what gets sent</h3><p>Walk through a fictional application and see where the queue pauses for you.</p></div>${btn('demo', 'Try a practice run', 'play')}</article>
    <article><span>03</span><div><h3>Work with your agent</h3><p>Search and shortlist from Codex or Claude Code. You control sending here.</p></div>${btn('agent', 'Get setup prompt', 'terminal')}</article></section>`
  } else if (!searched && !app.state.jobs.length) {
    html += `<section class="hero compact"><div><h2>${setup ? 'Finish your profile' : 'Your search is ready'}</h2><p>${setup ? 'To enable auto-apply, add ' + esc(app.state.missing.join(', ')) + '.' : 'Find jobs to review your matches. Applications stay paused until you enable them.'}</p><div class="actions">${btn('profile', setup ? 'Set up profile' : 'Edit profile', 'user')}${btn('demo', 'Try a practice run', 'play')}</div></div><img class="stamp" src="/stamp.svg" alt=""></section>`
  } else {
    html += `<div class="row summary"><div><b>${app.state.attempts} of ${app.state.profile.daily} attempts today</b><p class="small">${searched ? 'Checked ' + stamp(app.state.refreshed) : 'Saved links only'} · ${esc(app.state.profile.workMode === 'Any' ? 'All workplaces' : app.state.profile.workMode)}</p></div><div class="actions">${btn('demo', 'Practice run', 'play', 'link')}${searched ? btn('boards', 'Board coverage', 'down') : ''}</div></div>`
    if (setup)
      html += `<div class="row notice"><div>To enable auto-apply, add ${esc(app.state.missing.join(', '))}.</div>${btn('profile', 'Set up profile', 'user')}</div>`
    if (app.state.stats.some((s) => s.error))
      html +=
        '<div class="notice row">Some boards did not respond.' + btn('boards', 'View details') + '</div>'
  }
  if (app.state.jobs.length || searched || demo()) {
    const groups = {
      all: 'All roles',
      saved: 'Saved',
      attention: 'Needs you',
      review: 'To review',
      ready: 'Ready',
      complete: demo() ? 'Simulated' : 'Applied',
      blocked: 'On hold',
      skipped: 'Skipped',
    }
    html += `<div class="toolbar"><div class="tabs">${Object.entries(groups)
      .map(([k, v]) =>
        btn(
          'filter',
          v + ' ' + app.state.jobs.filter((j) => inGroup(j, k)).length,
          '',
          k === app.filter ? 'active' : '',
          k,
        ),
      )
      .join('')}</div>
    <input type="search" id="query" aria-label="Filter jobs" placeholder="Filter by title, company or city" value="${esc(app.term)}"></div><div id="results"></div>`
  }
  page.innerHTML =
    html +
    `<footer><span>${icon('lock')} Profiles saved on this device</span>${btn('agent', 'Connect an agent', 'terminal', 'link')}</footer>`
  if ($('#results')) results()
}
export function results() {
  const visible = app.state.jobs.filter(
    (j) =>
      inGroup(j, app.filter) &&
      [j.title, j.company, j.location, j.mode, j.kind]
        .join(' ')
        .toLowerCase()
        .includes(app.term.toLowerCase().trim()),
  )
  $('#results').innerHTML =
    (visible.slice(0, app.limit).map(row).join('') ||
      '<div class="empty"><h3>No matching jobs</h3><p>Try a different filter or adjust your search.</p></div>') +
    (visible.length > app.limit
      ? '<div class="row">' +
        btn('more', 'Show more · ' + (visible.length - app.limit) + ' left', 'down', 'link') +
        '</div>'
      : '')
}
const tileFor = (company) => {
  const { letter, tone } = tile(company)
  return `<span class="tile tone${tone}" aria-hidden="true">${esc(letter)}</span>`
}
function row(j) {
  const about = [j.company, place(j), ago(j.date)].filter(Boolean).join(' · ')
  return `<div class="listing">
    <button type="button" class="open" data-act="detail" data-id="${esc(j.id)}">${tileFor(j.company)}<span class="body"><b>${esc(j.title)}</b><small>${esc(about)}</small></span>${pill(j)}</button>
    <button type="button" class="save ${j.saved ? 'selected' : ''}" aria-pressed="${j.saved}" aria-label="${j.saved ? 'Unsave' : 'Save'} ${esc(j.title)}" title="${j.saved ? 'Remove from saved' : 'Save for later'}" data-act="bookmark" data-id="${esc(j.id)}">${icon('save')}</button></div>`
}
