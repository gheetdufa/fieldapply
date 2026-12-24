export const app = {
  state: null,
  id: '',
  tab: 'inbox',
  filter: 'all',
  limit: 40,
  term: '',
  sort: 'match',
  job: null,
  queue: [],
  reviewing: '',
  home: '',
  working: false,
  offline: false,
}
export const demo = () => app.id === 'demo'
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
  if (app.id !== id) return false
  app.state = state
  app.id = state.id
  return true
}
