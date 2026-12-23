import { $, btn, esc } from './html.js'
import { icon } from './icons.js'
import { morph } from './morph.js'
import { panelClosed, panelOpened } from './route.js'
import { inGroup } from './status.js'
import { app, demo, limitReached } from './store.js'

export const page = $('#page'),
  modal = $('#dialog')
// Clicking the dimmed page behind a dialog closes it. Dragging a text selection out does not.
let pressed = null
modal.addEventListener('pointerdown', (e) => (pressed = e.target))
modal.addEventListener('click', (e) => {
  // The second half of a double click on a job lands here once its panel is open.
  if (e.target === modal && pressed === modal && e.detail < 2) modal.close()
})
modal.addEventListener('close', () => {
  document.body.append(toast)
  app.reviewing = ''
  panelClosed()
})
// Changes whenever the panel shows something else, and is 0 while it is closed. Slow work
// compares it, so a panel the person closed or moved on from never comes back by itself.
let serial = 0
export const showing = () => (modal.open ? serial : 0)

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
  placeToast()
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.hidden = true), error || back ? 8000 : 4000)
}
// An open dialog covers the page, so the message has to live inside it to be seen. Above the
// pinned buttons it hides nothing and moves nothing. Without those it goes under the title.
function placeToast() {
  const foot = $('.foot')
  if (!modal.open) document.body.append(toast)
  else if (foot && getComputedStyle(foot).position === 'sticky') foot.prepend(toast)
  else $('.bar').after(toast)
}
export function hideToast() {
  undo = null
  toast.hidden = true
}
export function takeUndo() {
  const fn = undo
  hideToast()
  return fn
}
const control = (el) => el?.dataset?.act && `[data-act="${el.dataset.act}"][data-id="${el.dataset.id || ''}"]`
export function dialog(title, html, { sheet = false, tools = '', foot = '' } = {}) {
  const was = modal.open && modal.contains(document.activeElement) && control(document.activeElement)
  serial++
  if (!toast.hidden) document.body.append(toast)
  modal.className = sheet ? 'sheet' : ''
  // Errors sit beside the buttons that caused them, where nothing can scroll over them.
  const error = '<div id="modalError" class="error" role="alert" hidden></div>'
  modal.innerHTML = `<header class="bar"><h2 id="dialogTitle" tabindex="-1">${esc(title)}</h2>${tools}<button type="button" data-act="close" data-id="" aria-label="Close" title="Close">${icon('x')}</button></header>
    <div class="pad stack">${foot ? '' : error}${html}</div>${foot && `<footer class="foot">${error}${foot}</footer>`}`
  if (!modal.open) {
    modal.showModal()
    panelOpened()
  }
  if (!toast.hidden) placeToast()
  modal.scrollTop = 0
  // Stay on the button that was pressed if it is still here. Otherwise start at the title,
  // which also tells a screen reader what this is.
  const same = was && modal.querySelector(was)
  if (same && !same.disabled) same.focus()
  else if (!modal.querySelector('[autofocus]')) $('#dialogTitle').focus()
}
export function status() {
  const { state } = app
  const armed = state.profiles.find((p) => p.id === state.armed)
  const mine = !state.busy || state.busy === app.id
  const other = state.profiles.find((p) => p.id === state.busy)?.label
  const progress = app.offline
    ? ''
    : mine
      ? state.progress
      : `FieldApply is working on ${other ? `the “${other}” profile` : 'the practice run'}.`
  const spent = armed?.id === app.id && limitReached()
  morph(
    $('#status'),
    (demo()
      ? `<div class="practising" data-key="practice"><span><b>Practice mode.</b> These jobs are made up. No employer is contacted.</span>${btn('exit', 'Exit practice')}</div>`
      : '') +
      (app.offline
        ? `<div class="stopped" data-key="stopped"><span><b>FieldApply isn’t running.</b> Nothing is being sent. Open it again and this page carries on by itself.</span></div>`
        : armed
          ? `<div class="live" data-key="live"><span><b>Auto-apply is on</b> for <bdi>${esc(armed.label)}</bdi>. ${
              spent
                ? 'Today’s limit is used up, so nothing more goes out until tomorrow.'
                : 'Applications are being sent.'
            }</span>${btn('pause', 'Pause now', 'pause')}</div>`
          : '') +
      (progress
        ? `<div class="working" data-key="working"><i class="spinner"></i><span>${esc(progress)}</span></div>`
        : ''),
  )
  // The page is hidden behind an open panel, so repeat progress inside it.
  const inside = $('.foot small')
  if (inside) {
    inside.dataset.text ??= inside.textContent
    const text = progress || inside.dataset.text
    if (inside.textContent !== text) inside.textContent = text
  }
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
  const waiting = app.state.jobs.filter((j) => inGroup(j, 'attention')).length
  const name = tabs.find(([k]) => k === app.tab)[1]
  document.title = `${waiting ? '(' + waiting + ') ' : ''}${demo() ? 'Practice' : name} · FieldApply`
  morph(
    $('#side'),
    `<div class="mast">
    <button type="button" class="brand" data-act="inbox" data-id="home" aria-label="FieldApply home"><img src="/mark.svg" alt=""><span>FieldApply</span></button>
    <nav aria-label="Main">${tabs
      .map(
        ([k, label]) =>
          `<button type="button" data-act="${k}" ${app.tab === k ? 'class="active" aria-current="page"' : ''}>${esc(label)}${k === 'inbox' && waiting ? ` <span class="count">${waiting}<span class="sr"> waiting for you</span></span>` : ''}</button>`,
      )
      .join('')}</nav>
    <div class="utility">${tool('help', 'Help', 'help')}${tool('agent', 'Agent setup', 'terminal')}${demo() ? '' : tool('credits', 'Credits', 'ticket')}
    <button type="button" class="profile" aria-label="Choose profile. Now: ${esc(app.state.label)}" title="${esc(app.state.label)}" data-act="profiles">${icon('user')}<span>${esc(app.state.label)}</span>${icon('down')}</button></div>
  </div>`,
  )
}
// Small screens have no room for the profile name in the header, so it goes above the title.
const whose = () =>
  !demo() && app.state.profiles.length > 1
    ? `<p class="whose">${icon('user')}${esc(app.state.label)}</p>`
    : ''
export const heading = (title, actions = '', lead = '') =>
  `<header class="heading"><div>${whose()}<h1 tabindex="-1">${esc(title)}</h1>${lead ? '<p>' + esc(lead) + '</p>' : ''}</div><div class="actions">${actions}</div></header>`
export const footer = () =>
  `<footer class="page-foot"><span>${icon('lock')}Your details stay on this computer until an application is filled in.</span>${btn('help', 'How FieldApply works', '', 'link')}</footer>`
