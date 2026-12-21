import { clean, list, assess, jobVersion } from './domain.mjs'
const hosts = {
  'job-boards.greenhouse.io': 'greenhouse',
  'boards.greenhouse.io': 'greenhouse',
  'jobs.lever.co': 'lever',
  'jobs.ashbyhq.com': 'ashby',
}
const token = /^[\w-]{1,90}$/
export function board(value) {
  const s = value.trim()
  let kind, slug
  if (/^https:\/\//i.test(s)) {
    const url = new URL(s)
    kind = hosts[url.hostname]
    slug = url.pathname.split('/')[1]
  } else [kind, slug] = s.split(':')
  if (!['greenhouse', 'lever', 'ashby'].includes(kind) || !slug || !token.test(slug))
    throw Error(
      'Use a public Greenhouse, Lever or Ashby board URL or a platform:employer line. Check ' +
        s.slice(0, 80),
    )
  return { kind, slug }
}
export function canonical(kind, slug, id) {
  if (!token.test(slug) || !token.test(id)) throw Error('Invalid posting identifier.')
  if (kind === 'greenhouse') return 'https://job-boards.greenhouse.io/' + slug + '/jobs/' + id
  if (kind === 'lever') return 'https://jobs.lever.co/' + slug + '/' + id + '/apply'
  if (kind === 'ashby') return 'https://jobs.ashbyhq.com/' + slug + '/' + id + '/application'
  throw Error('Unsupported board')
}
export function checkDestination(job, url) {
  if (!job.kind || !job.slug || !job.key) return false
  const expected = new URL(canonical(job.kind, job.slug, job.key))
  const target = new URL(url)
  return (
    target.origin === expected.origin &&
    target.pathname.replace(/\/$/, '') === expected.pathname &&
    !target.username &&
    !target.password
  )
}
const htmlText = (value) =>
  clean(
    String(value ?? '')
      .replace(
        /&(amp|lt|gt|quot|apos|#39|nbsp);/g,
        (_, ent) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' })[ent],
      )
      .replace(/<\/(li|p|h\d|div)>|<br\s*\/?>/gi, ' • ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#(\d+);/g, (_, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : ' ')),
  )
export function normalize(kind, slug, item) {
  const key = String(item.id ?? '')
  const title = htmlText(item.title ?? item.text)
  if (!title || !key || item.isListed === false) return null
  const location = clean(item.location?.name ?? item.categories?.location ?? item.location)
  const company = clean(
    item.company_name || slug.replace(/[-_]/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()),
  )
  const description = (
    kind === 'lever'
      ? clean(
          [
            item.descriptionPlain,
            ...(item.lists ?? []).map((l) => htmlText(l.content)),
            item.additionalPlain,
          ].join(' '),
        )
      : htmlText(item.content ?? item.descriptionPlain ?? item.descriptionHtml)
  ).slice(0, 60000)
  const mode =
    { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site', 'on-site': 'On-site' }[
      String(item.workplaceType).toLowerCase()
    ] || ''
  const job = {
    id: [kind, slug.toLowerCase(), key].join(':'),
    kind,
    slug,
    key,
    title,
    company,
    location,
    description,
    mode,
    date: clean(
      item.publishedAt ??
        item.first_published ??
        item.updated_at ??
        (item.createdAt ? new Date(item.createdAt).toISOString() : ''),
    ),
    url: canonical(kind, slug, key),
  }
  return { ...job, version: jobVersion(job) }
}
export async function getJSON(url) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw Error('Board returned ' + res.status)
  return res.json()
}
async function read(kind, slug, load) {
  if (kind === 'greenhouse')
    return (await load('https://boards-api.greenhouse.io/v1/boards/' + slug + '/jobs?content=true')).jobs
  if (kind === 'ashby') return (await load('https://api.ashbyhq.com/posting-api/job-board/' + slug)).jobs
  // Bound high-volume boards, rotate through pages across refreshes.
  throw Error('Unsupported provider')
}
export async function discover(profile, offsets = {}, load = getJSON) {
  const boards = list(profile.boards).map(board)
  if (boards.length > 30) throw Error('Choose up to 30 boards per profile.')
  const stats = [],
    jobs = new Map(),
    next = { ...offsets }
  async function one({ kind, slug }) {
    const source = kind + ':' + slug
    try {
      let rows
      if (kind === 'lever') {
        const skip = Number(offsets[source]) || 0
        rows = await load('https://api.lever.co/v0/postings/' + slug + '?mode=json&limit=150&skip=' + skip)
        next[source] = rows.length >= 150 ? skip + 150 : 0
      } else rows = await read(kind, slug, load)
      let count = 0
      for (const item of rows) {
        const job = normalize(kind, slug, item)
        if (job && assess(profile, job)) {
          jobs.set(job.id, job)
          count++
        }
      }
      stats.push({ source, count, total: rows.length, more: !!next[source] })
    } catch (e) {
      stats.push({ source, error: e.message.slice(0, 140) })
    }
  }
  for (let i = 0; i < boards.length; i += 3) await Promise.all(boards.slice(i, i + 3).map(one))
  return { jobs: [...jobs.values()], stats, offsets: next }
}
export async function current(job, load = getJSON) {
  let item
  if (job.kind === 'greenhouse') {
    item = await load(
      'https://boards-api.greenhouse.io/v1/boards/' + job.slug + '/jobs/' + job.key + '?questions=true',
    )
  } else if (job.kind === 'lever') {
    item = await load('https://api.lever.co/v0/postings/' + job.slug + '/' + job.key + '?mode=json')
  } else item = (await read(job.kind, job.slug, load)).find((i) => i.id === job.key)
  if (!item || String(item.id) !== job.key) throw Error('This listing may have closed.')
  const latest = normalize(job.kind, job.slug, item)
  if (!latest || job.version !== latest.version)
    throw Error('Posting changed. Refresh the board and review the new listing.')
  const hints = {}
  for (const q of item.questions ?? []) {
    for (const f of q.fields ?? [])
      if (f.name) {
        hints[f.name] = {
          label: clean(q.label),
          required: !!q.required,
          choices: (f.values ?? []).map((v) => clean(v.label)).filter(Boolean),
          multiple: f.type === 'multi_value_multi_select',
        }
      }
  }
  return hints
}
