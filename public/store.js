// One place for what the interface currently shows. The server owns the data and
// `app.state` is its latest answer. Everything else here is view state only.
export const app = {
  state: null,
  id: '',
  tab: 'inbox',
  filter: 'all',
  limit: 40,
  term: '',
  sort: 'match',
  job: null,
  // Job ids the open panel steps through, in the order they were listed.
  queue: [],
  // The group being worked through one by one, or empty when browsing.
  reviewing: '',
  // The profile practice was opened from, so leaving it leads back there.
  home: '',
  working: false,
  // Set while the local server can't be reached.
  offline: false,
}
export const demo = () => app.id === 'demo'
// Auto-apply is on for the profile on screen, and whether it can still send today.
export const live = () => !!app.state.armed && app.state.armed === app.id
export const limitReached = () => app.state.attempts >= app.state.profile.daily

const key = () => document.querySelector('meta[name=fieldapply]')
const send = (path, body) =>
  fetch(path, {
    headers: {
      'X-FieldApply': key().content,
      'Content-Type': 'application/json',
    },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    app.offline = true
    throw Object.assign(
      Error('FieldApply isn’t running. Open it again, then repeat this. What you typed is still here.'),
      { offline: true },
    )
  })
export async function request(path, body) {
  let res = await send(path, body)
  if (res.status === 403) {
    // FieldApply was restarted, which changes the page's key. Pick up the new one and carry on.
    const fresh = await (await send('/')).text()
    key().content = fresh.match(/name="fieldapply" content="([a-f0-9]+)"/)?.[1] || key().content
    res = await send(path, body)
  }
  app.offline = false
  const result = await res.json()
  if (!res.ok)
    throw Object.assign(Error(result.error || 'Please reload the page.'), {
      field: result.field,
      code: result.code,
    })
  return result
}
export const action = (op, data = {}) => request('/action', { op, id: app.id, ...data })
export const credit = (op, data = {}) => request('/credits', { op, id: app.id, ...data })
export async function load() {
  const { id } = app
  const state = await request('/state?id=' + encodeURIComponent(id))
  // The person may have switched profile while this was on its way.
  if (app.id !== id) return false
  app.state = state
  app.id = state.id
  return true
}
