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
    return dialog('Sponsored credits', '<p>' + esc(error.message) + '</p>' + redeemForm())
  }
  const explanation =
    '<p>Search, form checks and automatic applications are free locally. Credits cover optional job checklists only. Codex and Claude Code use your own accounts.</p>'
  if (!c.configured)
    return dialog(
      'Sponsored credits',
      explanation +
        '<div class="well"><h3>No sponsor connected</h3><p>Sign up on the sponsor’s website. Start this app with the sponsor’s HTTPS address in <strong>FIELDAPPLY_BROKER_URL</strong>, then return here.</p></div><small>Never paste an API key into FieldApply or an agent chat.</small>',
    )
  let html = `<div class="eyebrow">${esc(c.host)}</div>` + explanation
  if (c.expired) html += '<p>Access expired or was revoked. Sign in again or contact the sponsor.</p>'
  if (!c.connected)
    html +=
      '<div class="well"><h3>Get $20 for job checklists</h3><p><a rel="noreferrer" target="_blank" href="https://' +
      esc(c.host) +
      '/signup">Sign up or sign in with Google ↗</a></p><p>One allowance per verified account, subject to the sponsor’s budget. Paste the code here within ten minutes. Existing members keep their balance.</p></div>' +
      redeemForm()
  else
    html += `<div class="well"><h2>${dollars(c.remaining)} left</h2><p>${dollars(c.granted, 2)} granted toward job briefs. Open a supported role to request a checklist.</p></div>${c.pending ? '<p>Your request is waiting for the owner.</p>' : c.canRequest ? btn('refill', 'Request more credit', '', 'primary') : '<small>Requests open at $5 or less, once per day.</small>'}
 <details><summary>Replace or disconnect access</summary><p>Sign in again at your sponsor’s site to replace expired access. Disconnecting deletes the local token and device signing key. Ask the owner to revoke a lost token.</p>${redeemForm()}${btn('forget', 'Disconnect on this device', '', 'link danger')}</details>`
  dialog('Sponsored credits', html)
}
export function redeemForm() {
  return '<form id="redeem" class="stack"><label>Private connection code<input type="password" name="invite" autocomplete="off" placeholder="invite_…" maxlength="71" pattern="invite_[0-9a-f]{64}" required></label><small>Use the one-time code from FieldApply. Never enter an API key.</small><button class="primary">Connect device</button></form>'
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
