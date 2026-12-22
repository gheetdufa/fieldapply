import { employer } from './employers.js'
import { btn, esc } from './html.js'
import { icon } from './icons.js'
import { promptText } from './prompt.js'
import { dialog } from './shell.js'
import { nextStep } from './next.js'
import { app, demo } from './store.js'

export function agentSetup() {
  dialog(
    'Connect your agent',
    `<div><h2>Paste into Codex or Claude Code</h2><p>Use this in an existing session. The agent can work through the CLI without changing your settings.</p></div>
    <textarea rows="7" id="promptText" aria-label="Agent setup prompt" readonly>${esc(promptText)}</textarea><div class="actions">${btn('copy', 'Copy setup prompt', 'copy', 'primary')}<span id="copied" role="status"></span></div>
    <div class="well"><h3>Or launch with built-in tools</h3><p>Run one of these commands from the FieldApply folder. The connection lasts for that session.</p>
    <code>./fieldapply agent codex</code><code>./fieldapply agent claude</code></div>
    <small>Requires access to the repository and your own agent account. The tools can inspect and shortlist jobs. Approval and automatic sending stay in FieldApply.</small>`,
  )
}
export function addJob() {
  dialog(
    'Add job',
    `<form id="addJob" class="stack"><label>Public job link<input type="url" name="url" required placeholder="https://" maxlength="2048"></label>
  <p>We’ll look up supported listings. For other sites, enter a title to track the link and finish on the employer’s site. Use public links without sign-in tokens.</p>
  <label>Job title<input name="title" maxlength="200"></label><div class="grid"><label>Company<input name="company" maxlength="150"></label><label>Location<input name="location" maxlength="180"></label></div>
  <button class="primary">Save job</button></form>`,
  )
}
export function profiles() {
  dialog(
    'Applicant profiles',
    app.state.profiles
      .map(
        (a) =>
          '<button class="item" data-act="switch" data-id="' +
          a.id +
          '"><span class="body">' +
          esc(a.label) +
          '</span>' +
          icon(app.id === a.id ? 'check' : 'right') +
          '</button>',
      )
      .join('') +
      '<form id="create" class="stack"><label>New profile name<input required name="name" placeholder="Applicant or search name"></label><button class="primary" type="submit">Create separate profile</button></form><small>Profiles keep résumés, answers and queues separate. Anyone with access to this Mac account can read them.</small>' +
      btn('demo', 'Practice with sample data', 'play'),
  )
}
export function enable() {
  dialog(
    'Turn on auto-apply',
    '<div class="notice"><b>Real applications will be sent</b><p>FieldApply will search now and hourly while the server runs. It processes the queue every five minutes, even when this tab is closed.</p></div>' +
      '<div class="well"><h3>' +
      esc(app.state.profile.first + ' ' + app.state.profile.last) +
      '</h3><p>' +
      esc(app.state.resume) +
      ' · Up to ' +
      app.state.profile.daily +
      ' attempts per day</p><p>' +
      esc(app.state.profile.titles) +
      '</p><p>' +
      esc(app.state.profile.locations || 'All locations') +
      ' · ' +
      esc(app.state.profile.workMode) +
      '</p></div>' +
      '<p>Approved roles and matches that pass your filters may go out without any further review. Forms may receive your PDF before the final click. Use only employers where automated applications are permitted.</p>' +
      '<form id="enable" class="stack"><label>Type APPLY to authorize this session<input required autocomplete="off" pattern="APPLY" name="confirm"></label><button class="primary">Enable & run</button></form>',
  )
}
export function boards() {
  const failed = app.state.stats.filter((s) => s.error)
  const row = (s) => {
    const { name, platform } = employer(s.source)
    return `<li><span><b>${esc(name)}</b><small>${esc(platform)}</small></span><span class="${s.error ? 'danger' : ''}">${esc(
      s.error || s.count + ' of ' + s.total + ' postings match' + (s.more ? ', more next time' : ''),
    )}</span></li>`
  }
  dialog(
    'Employers checked',
    (failed.length
      ? `<p>${failed.length} of ${app.state.stats.length} did not respond. This is usually temporary. If it keeps happening, check the address in Profile & search.</p>`
      : '<p>Each number shows how many of an employer’s open jobs match your titles and locations.</p>') +
      `<ul class="coverage">${[...failed, ...app.state.stats.filter((s) => !s.error)].map(row).join('')}</ul>`,
  )
}
export function reviewed() {
  const step = demo()
    ? {
        title: 'That was the last one',
        body: 'Run the simulation again to see your answers go through.',
        act: 'close',
        label: 'Back to practice',
      }
    : nextStep(app.state)
  dialog(
    'Review finished',
    `<div class="done">${icon('check')}<h2>${esc(step.title)}</h2><p>${esc(step.body)}</p><div class="actions">${
      step.act ? btn(step.act, step.label, '', 'primary', step.key || '') : ''
    }${step.act === 'close' ? '' : btn('close', 'Back to jobs')}</div></div>`,
  )
}
export function leaveProfile() {
  dialog('Save your changes?', '<p>You changed this profile. Leaving now loses what you typed.</p>', {
    foot:
      btn('discard', 'Leave without saving', '', 'link danger') +
      btn('close', 'Keep editing') +
      btn('save-first', 'Save profile', '', 'primary'),
  })
}
// Search works with Node alone. Reading forms needs a local Chromium. Without this
// check a job would be marked as manual only because a tool is not installed.
export function needsBrowser() {
  const steps = ['npm install --no-save playwright', './node_modules/.bin/playwright install chromium']
  dialog(
    'One install left',
    `<p>Searching works already. To read and fill in forms, FieldApply uses its own copy of the Chromium browser, which isn’t installed yet.</p>
    <p>Stop the app with Control-C, run these two commands in the FieldApply folder, then start it again.</p>
    ${steps.map(command).join('')}<small>Together they download a few hundred megabytes. Your jobs and profile are not affected.</small>`,
  )
}
export const command = (text) =>
  `<div class="command"><code>${esc(text)}</code><button type="button" data-act="copy-text" data-id="${esc(text)}" aria-label="Copy command" title="Copy command">${icon('copy')}</button></div>`
