import { $, btn, esc } from './html.js'
import { dialog, modal } from './shell.js'
import { app, credit } from './store.js'
import { clock } from './time.js'

export const dollars = (value, places = 4) => '$' + (value / 1000000).toFixed(places)
const title = 'Credits'
const about =
  '<p>Credits pay for one optional extra, an AI checklist of what a posting requires. Searching, checking forms and applying are always free.</p>'
const note = (html, tone = '') => `<div class="meaning ${tone}"><div>${html}</div></div>`
const retry = () => btn('credits', 'Try again', '', 'primary')
const disconnect = () => `<p>${btn('forget', 'Disconnect this computer', '', 'link danger')}</p>`

export async function credits(op = 'balance', data = {}) {
  // Open straight away, so a slow sponsor never looks like a button that did nothing.
  if (op === 'balance') dialog(title, '<p role="status">Checking your balance…</p>')
  let html
  try {
    html = view(await credit(op, data))
  } catch (error) {
    if (op !== 'balance') throw error
    html = `${note(`<p>${esc(error.message)}</p>`, 'handoff')}<div class="actions">${retry()}</div>
      <details><summary>Disconnect</summary><p>This removes the saved connection from this computer. You would need a new code to connect again.</p>${disconnect()}</details>`
  }
  // They may have closed this, or opened a job, while the sponsor was answering.
  if (!modal.open || $('#dialogTitle').textContent !== title) return
  dialog(title, html)
  if (document.activeElement === document.body) $('#dialog [data-act=close]').focus()
}
function view(c) {
  if (c.badAddress)
    return `${about}${note(
      '<p><b>The sponsor address doesn’t work</b></p><p><strong>FIELDAPPLY_BROKER_URL</strong> needs to look like https://fieldapply.com. Stop FieldApply, correct the address and start it again.</p>',
      'handoff',
    )}`
  if (!c.configured)
    return `${about}${note(
      '<p><b>No sponsor connected</b></p><p>If someone is sponsoring you, sign up on their site. Then stop FieldApply, start it with the address they gave you in <strong>FIELDAPPLY_BROKER_URL</strong> and come back here.</p>',
    )}<small>Never paste an API key into FieldApply or an agent chat.</small>`
  if (c.clock)
    return `${note(
      '<p><b>Your computer’s clock looks wrong</b></p><p>The sponsor checks the time on each request and refused this one. Turn on automatic date and time in your computer’s settings, then try again. You’re still connected.</p>',
      'handoff',
    )}<div class="actions">${retry()}</div>
      <details><summary>The clock is right</summary><p>Get a new code on ${esc(c.host)} and connect again. Your balance is kept.</p>${redeemForm()}${disconnect()}</details>`
  if (!c.connected)
    return `${about}${
      c.expired
        ? note(
            '<p><b>This connection ended</b></p><p>It may have expired, or another computer or profile connected since. Get a new code to reconnect. Your balance is kept.</p>',
            'handoff',
          )
        : ''
    }
      <ol class="todo-steps"><li><b>Get a code</b><p>If your sponsor sent you one, go to the next step. Otherwise sign in with Google. New accounts can get $20 while the sponsor has room. A code from signing in lasts ten minutes.</p><a class="button" rel="noreferrer" target="_blank" href="https://${esc(c.host)}/signup">Open ${esc(c.host)}</a></li>
      <li><b>Paste your code</b><p>It works once. Credits work in one profile on one computer at a time.</p>${redeemForm()}</li></ol>`
  const share = c.granted ? Math.max(0, Math.min(100, (c.remaining / c.granted) * 100)) : 0
  return `<div class="balance"><b>${dollars(c.remaining, 2)}</b><span>left of ${dollars(c.granted, 2)}</span><progress max="100" value="${share}" aria-label="Credit left"></progress></div>
      <p>Open a job and choose <b>AI checklist</b> to use it. Each one costs up to one cent.</p>
      ${more(c)}
      <details><summary>Reconnect or disconnect</summary><p>To replace this connection, get a new code on ${esc(c.host)}. Credits work in one profile on one computer at a time. If you lose this computer, ask the sponsor to revoke it.</p>${redeemForm()}${disconnect()}</details>`
}
// Asking for more: possible now, waiting for an answer, or not yet.
function more(c) {
  if (c.pending) return note('<p>You asked for more credit. The sponsor hasn’t answered yet.</p>')
  const low = c.remaining <= 5000000
  const answer = low && c.declined ? 'The sponsor declined your last request. ' : ''
  if (c.canRequest)
    return `${answer && note(`<p>${answer}You can ask again.</p>`)}${btn('refill', 'Ask for more credit', '', 'primary')}`
  if (!low) return '<small>You can ask for more once you have $5 or less, up to once a day.</small>'
  // Older sponsors don't say when, only that it is too soon.
  const next = new Date(c.nextRequest || Date.now() + 864e5)
  const day = next.toDateString() === new Date().toDateString() ? 'today' : 'tomorrow'
  const time = c.nextRequest ? ' after ' + clock(c.nextRequest) : ''
  return note(`<p>${answer}You can ask ${answer ? 'again' : 'for more'} ${day}${time}.</p>`)
}
export function redeemForm() {
  return '<form id="redeem" class="inline"><label>Connection code<input type="password" name="invite" autocomplete="off" placeholder="invite_…" maxlength="71" pattern="invite_[0-9a-f]{64}" required></label><button class="primary">Connect</button></form>'
}

// Checklists cost money, so keep each one until the page is reloaded. A job's panel is
// redrawn whenever it is saved, checked or reopened.
const made = new Map()
const slot = (profile, jobId) => profile + ' ' + jobId
// The finished checklist for a job in this profile, or its progress, or nothing.
export const savedChecklist = (jobId) => made.get(slot(app.id, jobId)) || ''
export async function makeBrief() {
  const profile = app.id,
    jobId = app.job.id,
    key = slot(profile, jobId)
  // The panel may show another job, or none, by the time the answer arrives.
  const show = (html) => {
    const pane = $('#brief')
    if (!pane || app.id !== profile || app.job?.id !== jobId) return
    const inside = pane.contains(document.activeElement)
    pane.innerHTML = html
    // The pressed button is gone, so keep a keyboard user in the same section.
    if (inside) pane.closest('details').querySelector('summary').focus()
  }
  if (made.has(key)) return show(made.get(key))
  made.set(key, '<p role="status">Making a checklist. This can take up to a minute.</p>')
  show(made.get(key))
  try {
    const c = await credit('brief', { jobId })
    if (c.text) {
      made.set(
        key,
        `<h3>Job checklist</h3><p class="brief">${esc(c.text)}</p><small>${dollars(c.charge, 6)} used. Check it against the full posting.</small>`,
      )
      return show(made.get(key))
    }
    made.delete(key)
    const why = c.clock
      ? 'Your computer’s clock looks wrong, so the sponsor refused this.'
      : c.expired
        ? 'Your connection to the sponsor ended.'
        : 'Connect credits first.'
    show(`<p>${why}</p><div class="actions">${btn('credits', 'Open Credits', '', 'primary')}</div>`)
  } catch (error) {
    made.delete(key)
    show(
      `<p>${esc(error.message)}</p><div class="actions">${btn('brief', 'Try again', '', 'primary')}${btn('credits', 'Open Credits')}</div>`,
    )
  }
}
