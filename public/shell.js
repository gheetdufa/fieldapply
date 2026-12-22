import { $, btn, esc } from './html.js'
import { icon } from './icons.js'
import { app, demo } from './store.js'

export const page = $('#page'),
  modal = $('#dialog')
// Clicking the dimmed page behind a dialog closes it. Dragging a text selection out does not.
let pressed = null
modal.addEventListener('pointerdown', (e) => (pressed = e.target))
modal.addEventListener('click', (e) => {
  if (e.target === modal && pressed === modal) modal.close()
})
modal.addEventListener('close', () => document.body.append(toast))
let toastTimer
const toast = $('#toast')
let undo = null
export function alertUser(msg, error = false, back = null) {
  if (error && modal.open) {
    const box = $('#modalError')
    box.textContent = msg
    box.hidden = false
    box.scrollIntoView({ block: 'nearest' })
    return
  }
  undo = back
  toast.className = error ? 'error' : ''
  toast.innerHTML = `<span>${esc(msg)}</span>${back ? '<button type="button" data-act="undo">Undo</button>' : ''}`
  // An open dialog covers the page, so the message has to live inside it to be seen.
  ;(modal.open ? modal : document.body).append(toast)
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.hidden = true), error || back ? 8000 : 4000)
}
export function takeUndo() {
  const fn = undo
  undo = null
  toast.hidden = true
  return fn
}
export function dialog(title, html, { sheet = false, tools = '', foot = '' } = {}) {
  modal.className = sheet ? 'sheet' : ''
  modal.innerHTML = `<header class="bar"><h2 id="dialogTitle">${esc(title)}</h2>${tools}<button type="button" data-act="close" aria-label="Close" title="Close">${icon('x')}</button></header>
    <div class="pad stack"><div id="modalError" class="error" role="alert" hidden></div>${html}</div>${foot && `<footer class="foot">${foot}</footer>`}`
  if (!toast.hidden) modal.append(toast)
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
// Icon buttons keep their name in a span so small screens can show the icon alone.
const tool = (act, label, k) =>
  `<button type="button" data-act="${act}" aria-label="${label}" title="${label}">${icon(k)}<span>${label}</span></button>`
const tabs = [
  ['inbox', 'Jobs'],
  ['profile', 'Profile & search'],
  ['history', 'History'],
]
export function masthead() {
  $('#side').innerHTML = `<div class="mast">
    <button type="button" class="brand" data-act="inbox" aria-label="FieldApply home"><img src="/mark.svg" alt=""><span>FieldApply</span></button>
    <nav aria-label="Main">${tabs
      .map(
        ([k, label]) =>
          `<button type="button" data-act="${k}" ${app.tab === k ? 'class="active" aria-current="page"' : ''}>${esc(label)}</button>`,
      )
      .join('')}</nav>
    <div class="utility">${tool('agent', 'Agent setup', 'terminal')}${demo() ? '' : tool('credits', 'Credits', 'ticket')}
    <button type="button" class="profile" aria-label="Choose profile" data-act="profiles">${icon('user')}<span>${esc(app.state.label)}</span>${icon('down')}</button></div>
  </div>`
}
export const heading = (title, actions = '', lead = '') =>
  `<header class="heading"><div><h1>${esc(title)}</h1>${lead ? '<p>' + esc(lead) + '</p>' : ''}</div><div class="actions">${actions}</div></header>`
