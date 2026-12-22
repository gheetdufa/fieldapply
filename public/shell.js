import { $, btn, esc } from './html.js'
import { icon } from './icons.js'
import { app, demo } from './store.js'

export const page = $('#page'),
  modal = $('#dialog')
let toastTimer
export function alertUser(msg, error = false) {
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
export function dialog(title, html) {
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
export function status() {
  const any = app.state.armed,
    here = any === app.id
  $('#status').innerHTML =
    (any
      ? '<div class="notice row"><b>Live applications on · ' +
        esc(app.state.profiles.find((p) => p.id === any)?.label) +
        '</b>' +
        btn('pause', 'Pause now', 'pause') +
        '</div>'
      : '') +
    (app.working || app.state.busy
      ? '<div class="note">' + esc(app.state.progress || 'Working…') + '</div>'
      : '')
}
export const heading = (title, actions = '') =>
  `<header class="heading"><div><div class="eyebrow">${esc(demo() ? 'Practice · No real applications' : app.state.presets[app.state.profile.field].name)} · ${app.state.armed === app.id ? 'Auto-apply on' : 'Auto-apply off'}</div><h1>${esc(title)}</h1></div><div class="actions">${actions}</div></header>`
