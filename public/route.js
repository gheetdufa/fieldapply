import { app } from './store.js'

// The address bar mirrors the current screen, so Back, reload and bookmarks work.
// It holds a screen name and a local profile id. Nothing about the applicant.
const names = { inbox: 'jobs', profile: 'profile', history: 'history' }
export function address({ id = app.id, tab = app.tab, first = app.state?.profiles[0]?.id } = {}) {
  const path = '#/' + (names[tab] || 'jobs')
  return id === first ? path : path + '?profile=' + encodeURIComponent(id)
}
export function parse(hash) {
  const [path, query = ''] = String(hash).replace(/^#\/?/, '').split('?')
  return {
    tab: Object.keys(names).find((k) => names[k] === path) || 'inbox',
    id: new URLSearchParams(query).get('profile') || '',
  }
}
// An open panel is one step in the browser's history, so Back closes it and stays on the page.
let leaving = false,
  waiting = false
export function remember({ replace = false } = {}) {
  if (leaving) {
    waiting = true
    return
  }
  const next = address()
  if (location.hash === next) return
  // The first render, a corrected address and leaving through a panel don't add a step.
  const swap = replace || !location.hash || history.state?.panel
  history[swap ? 'replaceState' : 'pushState'](null, '', next)
}
export function panelOpened() {
  if (!leaving && !history.state?.panel) history.pushState({ panel: true }, '', location.href)
}
export function panelClosed() {
  if (!history.state?.panel || leaving) return
  leaving = true
  history.back()
}
/** True when this step back was only the closed panel's own. */
export function returned() {
  if (!leaving) return false
  leaving = false
  if (waiting) {
    waiting = false
    remember()
  }
  return true
}
