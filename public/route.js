import { app } from './store.js'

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
let leaving = false,
  waiting = false
export function remember({ replace = false } = {}) {
  if (leaving) {
    waiting = true
    return
  }
  const next = address()
  if (location.hash === next) return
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
export function returned() {
  if (!leaving) return false
  leaving = false
  if (waiting) {
    waiting = false
    remember()
  }
  return true
}
