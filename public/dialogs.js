import { employer } from './employers.js'
import { btn, esc, tileFor } from './html.js'
import { icon } from './icons.js'
import { promptText } from './prompt.js'
import { dialog } from './shell.js'
import { nextStep, plural, setupSteps } from './next.js'
import { app, demo, limitReached } from './store.js'

export function agentSetup() {
  dialog(
    'Work with an AI agent',
    `<p>Codex or Claude Code can search, compare and shortlist jobs for you. Approving, turning on auto-apply and sending stay with you in this window.</p>
    <section class="stack"><h3>Start with everything connected</h3><p>Run one of these in the FieldApply folder. The connection lasts for that session.</p>${command('./fieldapply agent claude')}${command('./fieldapply agent codex')}</section>
    <section class="stack"><h3>Or paste this into a session you already have open</h3>
    <textarea rows="5" id="promptText" aria-label="Agent setup prompt" readonly>${esc(promptText)}</textarea><div class="actions">${btn('copy', 'Copy setup prompt', 'copy', 'primary')}<span id="copied" role="status"></span></div></section>
    <small>You need your own Codex or Claude Code account. Job text and profile names are shared with the agent. Your résumé, contact details and answers are not.</small>`,
  )
}
export function addJob() {
  dialog(
    'Add a job link',
    `<form id="addJob" class="stack"><label>Link to the job<input type="url" name="url" required placeholder="https://" maxlength="2048" autofocus></label>
    <small>Links from Greenhouse, Lever, Ashby, Recruitee and SmartRecruiters fill in the rest. Use the public link, not one from a signed-in page.</small>
    <details><summary>Is it on another site?</summary><p>Add a title so you can track it here. You’ll apply on the employer’s site.</p><div class="stack"><label>Job title<input name="title" maxlength="200"></label><div class="grid"><label>Company<input name="company" maxlength="150"></label><label>Location<input name="location" maxlength="180"></label></div></div></details></form>`,
    { foot: btn('close', 'Cancel') + '<button class="primary" type="submit" form="addJob">Add job</button>' },
  )
}
export function profiles() {
  dialog(
    'Profiles',
    `<p>Each profile has its own résumé, search, answers and history. Keep one per person, or one per kind of job.</p>
    <ul class="people">${app.state.profiles
      .map(
        (a) =>
          `<li><button type="button" data-act="switch" data-id="${esc(a.id)}" ${app.id === a.id ? 'aria-current="true"' : ''}>${tileFor(a.label)}<span>${esc(a.label)}</span>${app.id === a.id ? icon('check') : ''}</button></li>`,
      )
      .join('')}</ul>
    <form id="create" class="inline"><label>New profile<input required name="name" maxlength="60" placeholder="A name or a kind of job"></label><button type="submit">Create</button></form>
    <small>Anyone who can use this computer account can open these profiles.</small>`,
    { foot: btn('demo', 'Try a practice run', 'play', 'link') },
  )
}
export function enable() {
  const { state } = app
  const { profile } = state
  const steps = setupSteps(state).filter((step) => !step.done)
  if (steps.length)
    return dialog(
      'Almost ready',
      `<p>Auto-apply needs these before it can send anything for you.</p><div class="todo-list">${steps
        .map((step) => btn('section', step.label, 'right', '', step.section))
        .join('')}</div>`,
    )
  const facts = [
    ['Applying as', profile.full || `${profile.first} ${profile.last}`],
    ['Résumé', state.resume],
    ['Looking for', profile.titles === '*' ? 'Any title' : profile.titles],
    [
      'Where',
      `${profile.locations || 'Any location'}, ${profile.workMode === 'Any' ? 'any workplace' : profile.workMode.toLowerCase()}`,
    ],
    ['Daily limit', plural(profile.daily, 'application')],
  ]
  const used = limitReached()
  dialog(
    'Turn on auto-apply',
    `<div class="meaning handoff">${icon('info')}<div><p><b>This sends real applications.</b></p><p>Jobs you approved go out first. Matches that pass every check and ask nothing new can also go out without another look from you.</p></div></div>
    ${used ? `<div class="meaning">${icon('info')}<div><p><b>Today’s limit is already used up.</b> You can turn this on now. The next applications go out tomorrow.</p></div></div>` : ''}
    <div class="sent"><dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
    <ul class="plain"><li>It searches now, then every hour, and works through the queue every five minutes. Closing this tab doesn’t stop it.</li><li>Some forms receive your PDF before the final click. A click already made can’t be undone.</li><li>Only use it with employers that allow automated applications.</li></ul>
    <form id="enable" class="stack" data-version="${esc(state.version)}"><label>Type APPLY to confirm<input required autocomplete="off" autocapitalize="characters" pattern="APPLY" name="confirm" placeholder="APPLY"></label></form>`,
    {
      foot:
        btn('close', 'Not now') +
        `<button class="primary" type="submit" form="enable">${used ? 'Turn on for tomorrow' : 'Turn on and send'}</button>`,
    },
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
    `<div class="finished">${icon('check')}<h2>${esc(step.title)}</h2><p>${esc(step.body)}</p><div class="actions">${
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
  const { folder, windows } = app.state
  const steps = [
    folder && `cd "${folder}"`,
    'npm install --no-save playwright',
    windows
      ? '.\\node_modules\\.bin\\playwright install chromium'
      : './node_modules/.bin/playwright install chromium',
  ].filter(Boolean)
  dialog(
    'One install left',
    `<p>Searching works already. To read and fill in forms, FieldApply uses its own copy of the Chromium browser, which isn’t installed yet.</p>
    <p>${windows ? 'Open PowerShell' : 'Open the Terminal app'} and run these one at a time. Leave FieldApply running.</p>
    ${steps.map(command).join('')}<p>When the last one finishes, come back and try again. There’s nothing to restart.</p>
    <small>Together they download a few hundred megabytes. Your jobs and profile are not affected.</small>`,
  )
}
export const command = (text) =>
  `<div class="command"><code>${esc(text)}</code><button type="button" data-act="copy-text" data-id="${esc(text)}" aria-label="Copy command" title="Copy command">${icon('copy')}</button></div>`
