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
  working: false,
}
export const demo = () => app.id === 'demo'
export async function request(path, body) {
  const res = await fetch(path, {
    headers: {
      'X-FieldApply': document.querySelector('meta[name=fieldapply]').content,
      'Content-Type': 'application/json',
    },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Please reload the page.')
  return result
}
export const action = (op, data = {}) => request('/action', { op, id: app.id, ...data })
export const credit = (op, data = {}) => request('/credits', { op, id: app.id, ...data })
export async function load() {
  app.state = await request('/state?id=' + encodeURIComponent(app.id))
  app.id = app.state.id
}
