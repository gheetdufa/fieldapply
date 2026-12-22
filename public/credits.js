import { $, btn, esc } from './html.js'
import { dialog } from './shell.js'
import { app, credit } from './store.js'

export const dollars = (value, places = 4) => '$' + (value / 1000000).toFixed(places)
export async function credits(op = 'balance', data = {}) {
  let c
  try {
    c = await credit(op, data)
  } catch (error) {
    if (op !== 'balance') throw error
    return dialog('Credits', '<p>' + esc(error.message) + '</p>' + redeemForm())
  }
  const about =
    '<p>Credits pay for one optional extra, an AI checklist of what a posting requires. Searching, checking forms and applying are always free.</p>'
  if (!c.configured)
    return dialog(
      'Credits',
      about +
        '<div class="meaning"><div><p><b>No sponsor connected</b></p><p>If someone is sponsoring you, sign up on their site. Then start FieldApply with the address they gave you in <strong>FIELDAPPLY_BROKER_URL</strong> and come back here.</p></div></div><small>Never paste an API key into FieldApply or an agent chat.</small>',
    )
  const share = c.granted ? Math.max(0, Math.min(100, (c.remaining / c.granted) * 100)) : 0
  const html = c.connected
    ? `<div class="balance"><b>${dollars(c.remaining, 2)}</b><span>left of ${dollars(c.granted, 2)}</span><progress max="100" value="${share}" aria-label="Credit left"></progress></div>
      <p>Open a job and choose <b>AI checklist</b> to use it. Each one costs up to one cent.</p>
      ${c.pending ? '<div class="meaning"><p>You asked for more credit. The sponsor hasn’t answered yet.</p></div>' : c.canRequest ? btn('refill', 'Ask for more credit', '', 'primary') : '<small>You can ask for more once you have $5 or less, up to once a day.</small>'}
      <details><summary>Reconnect or disconnect</summary><p>Sign in again on ${esc(c.host)} to replace expired access. If you lose this computer, ask the sponsor to revoke it.</p>${redeemForm()}<p>${btn('forget', 'Disconnect this computer', '', 'link danger')}</p></details>`
    : `${about}${c.expired ? '<div class="meaning handoff"><p>Your access expired or was revoked. Sign in again to reconnect.</p></div>' : ''}
      <ol class="todo-steps"><li><b>Sign in with Google</b><p>New accounts can get $20 while the sponsor has room. Your existing balance is kept.</p><a class="button" rel="noreferrer" target="_blank" href="https://${esc(c.host)}/signup">Open ${esc(c.host)}</a></li>
      <li><b>Paste your code</b><p>It works once and lasts ten minutes.</p>${redeemForm()}</li></ol>`
  dialog('Credits', html)
}
export function redeemForm() {
  return '<form id="redeem" class="inline"><label>Connection code<input type="password" name="invite" autocomplete="off" placeholder="invite_…" maxlength="71" pattern="invite_[0-9a-f]{64}" required></label><button class="primary">Connect</button></form>'
}
export async function makeBrief() {
  const pane = $('#brief')
  pane.textContent = 'Checking the public listing…'
  try {
    const result = await credit('brief', { jobId: app.job.id })
    if (!result.connected) throw Error('Connect sponsored credits first.')
    pane.innerHTML = `<h3>Job checklist</h3><p class="brief">${esc(result.text)}</p><small>${dollars(result.charge, 6)} used · ${dollars(result.remaining)} left. Verify against the full posting.</small>`
  } catch (e) {
    pane.textContent = e.message
  }
}
