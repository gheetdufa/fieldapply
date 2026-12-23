import { clean, list, assess, jobVersion, hash } from './domain.mjs'
const hosts = {
  'job-boards.greenhouse.io': 'greenhouse',
  'boards.greenhouse.io': 'greenhouse',
  'jobs.lever.co': 'lever',
  'jobs.ashbyhq.com': 'ashby',
  'jobs.smartrecruiters.com': 'smartrecruiters',
  'careers.smartrecruiters.com': 'smartrecruiters',
}
const token = /^[\w-]{1,180}$/
const recruiteeHost = /^([a-z0-9-]{1,63})\.recruitee\.com$/
const platforms = new Set([...Object.values(hosts), 'recruitee'])
// Only these known, pre-verified tenant redirects are accepted in the form runner.
const tenantHosts = new Map([
  ['jobs', 'careers.tellent.com'],
  ['channable', 'jobs.channable.com'],
])
// The code tells callers what kind of trouble it is: "closed" for good, "unreachable" for now, "refused"
// by the board, or a "link" that can't be used. Only a missing title has none.
const problem = (message, code) => Object.assign(Error(message), { code })
const closed = () => problem('This job may have closed. Open the posting to check.', 'closed')
const unreachable = () =>
  problem(
    'The job board isn’t responding. Check your connection, or try again in a few minutes.',
    'unreachable',
  )
function link(value) {
  let url
  try {
    url = new URL(String(value).trim())
  } catch {
    throw problem('That isn’t a full link. Copy the whole address, starting with https://.', 'link')
  }
  const known =
    Object.hasOwn(hosts, url.hostname) ||
    recruiteeHost.test(url.hostname) ||
    [...tenantHosts.values()].includes(url.hostname)
  // These sites all use https, so an older link still leads to the same page.
  if (known && url.protocol === 'http:') url.protocol = 'https:'
  return url
}
// Links to a form inside another page name the employer later, after a word of the platform's own.
function owner(kind, url) {
  const [first, second, name = ''] = url.pathname.split('/').slice(1)
  if (kind === 'greenhouse' && first === 'embed') return url.searchParams.get('for') ?? ''
  if (kind === 'smartrecruiters' && first === 'oneclick-ui') return second === 'company' ? name : ''
  return first
}
function official(url) {
  if (url.protocol !== 'https:' || url.port || url.username || url.password)
    throw problem('Use a public link that starts with https:// and has no password in it.', 'link')
  const tenant = url.hostname.match(recruiteeHost)
  return tenant
    ? { kind: 'recruitee', slug: tenant[1] }
    : { kind: hosts[url.hostname], slug: owner(hosts[url.hostname], url) }
}
export function board(value) {
  const s = value.trim()
  let kind, slug
  if (/^https?:\/\//i.test(s)) {
    const result = official(link(s))
    kind = result.kind
    slug = result.slug
  } else if (s.split(':').length === 2) [kind, slug] = s.split(':')
  if (
    !platforms.has(kind) ||
    !slug ||
    !token.test(slug) ||
    (kind === 'recruitee' && !recruiteeHost.test(slug + '.recruitee.com'))
  )
    throw problem(
      `“${s.slice(0, 80)}” isn’t a job board FieldApply can read. Use the link to the employer’s list of jobs.`,
      'link',
    )
  return { kind, slug }
}
export function canonical(kind, slug, id) {
  if (!token.test(slug) || !token.test(id)) throw Error('Invalid posting identifier.')
  if (kind === 'greenhouse') return 'https://job-boards.greenhouse.io/' + slug + '/jobs/' + id
  if (kind === 'lever') return 'https://jobs.lever.co/' + slug + '/' + id + '/apply'
  if (kind === 'ashby') return 'https://jobs.ashbyhq.com/' + slug + '/' + id + '/application'
  if (kind === 'recruitee')
    return 'https://' + (tenantHosts.get(slug) || slug + '.recruitee.com') + '/o/' + id + '/c/new'
  if (kind === 'smartrecruiters') return 'https://jobs.smartrecruiters.com/' + slug + '/' + id
  throw Error('Unsupported board')
}
// Search reads these boards, but their application pages have no form FieldApply can fill in.
export const offsite = new Set(['ashby', 'smartrecruiters'])
export function checkDestination(job, url) {
  if (!job.kind || !job.slug || !job.key || job.manualOnly || job.kind === 'manual' || offsite.has(job.kind))
    return false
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
  if (kind === 'recruitee') {
    item = {
      ...item,
      id: item.slug,
      content: [item.description, item.requirements].filter(Boolean).join(' '),
      location:
        (item.locations || [])
          .map((loc) => [loc.city, loc.state, loc.country].filter(Boolean).join(', '))
          .join(' / ') || item.location,
      publishedAt: item.published_at || item.created_at,
      workplaceType: item.hybrid ? 'Hybrid' : item.remote ? 'Remote' : item.on_site ? 'On-site' : '',
    }
  }
  if (kind === 'smartrecruiters') {
    item = {
      ...item,
      title: item.name,
      company_name: item.company?.name,
      location: item.location?.fullLocation,
      workplaceType: item.location?.hybrid ? 'Hybrid' : item.location?.remote ? 'Remote' : '',
      publishedAt: item.releasedDate,
      content: item.jobAd
        ? Object.values(item.jobAd.sections || {})
            .map((s) => s.text)
            .join(' ')
        : '',
    }
  }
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
    manualOnly: offsite.has(kind),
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
  const lost = () => {
    throw unreachable()
  }
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) }).catch(lost)
  if ([404, 410].includes(res.status)) throw closed()
  if (res.status >= 500 || [408, 429].includes(res.status)) lost()
  if (!res.ok) throw problem('The job board refused to answer. Open it in your browser instead.', 'refused')
  return res.json().catch(lost)
}
const rowsOf = (rows) => {
  if (!Array.isArray(rows)) throw unreachable()
  return rows
}
async function read(kind, slug, load) {
  if (kind === 'greenhouse')
    return rowsOf(
      (await load('https://boards-api.greenhouse.io/v1/boards/' + slug + '/jobs?content=true')).jobs,
    )
  if (kind === 'ashby')
    return rowsOf((await load('https://api.ashbyhq.com/posting-api/job-board/' + slug)).jobs)
  if (kind === 'recruitee')
    return rowsOf((await load('https://' + slug + '.recruitee.com/api/offers/')).offers)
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
      if (kind === 'smartrecruiters') {
        const skip = Number(offsets[source]) || 0
        const page = await load(
          'https://api.smartrecruiters.com/v1/companies/' + slug + '/postings?limit=100&offset=' + skip,
        )
        rows = rowsOf(page.content)
        next[source] = rows.length && skip + rows.length < page.totalFound ? skip + rows.length : 0
      } else if (kind === 'lever') {
        const skip = Number(offsets[source]) || 0
        rows = rowsOf(
          await load('https://api.lever.co/v0/postings/' + slug + '?mode=json&limit=150&skip=' + skip),
        )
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
      const message = e.code === 'closed' ? 'No job board at this address. Check the link.' : e.message
      stats.push({ source, error: message.slice(0, 140) })
    }
  }
  for (let i = 0; i < boards.length; i += 3) await Promise.all(boards.slice(i, i + 3).map(one))
  return { jobs: [...jobs.values()], stats, offsets: next }
}
async function fetchPosting(job, load) {
  let item
  if (job.kind === 'greenhouse') {
    item = await load(
      'https://boards-api.greenhouse.io/v1/boards/' + job.slug + '/jobs/' + job.key + '?questions=true',
    )
  } else if (job.kind === 'lever') {
    item = await load('https://api.lever.co/v0/postings/' + job.slug + '/' + job.key + '?mode=json')
  } else if (job.kind === 'smartrecruiters') {
    item = await load('https://api.smartrecruiters.com/v1/companies/' + job.slug + '/postings/' + job.key)
  } else
    item = (await read(job.kind, job.slug, load)).find(
      (i) => (job.kind === 'recruitee' ? i.slug : String(i.id)) === job.key,
    )
  if (!item || String(job.kind === 'recruitee' ? item.slug : item.id) !== job.key) throw closed()
  const latest = normalize(job.kind, job.slug, item)
  if (!latest) throw closed()
  return { item, latest }
}
export async function current(job, load = getJSON) {
  const { item, latest } = await fetchPosting(job, load)
  if (!latest || job.version !== latest.version)
    throw Error('The posting changed. Check for new jobs, then review it again.')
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

export async function importPosting({ url, title, company, location }, load = getJSON) {
  const parsed = link(url)
  const { kind, slug } = official(parsed)
  const branded = [...tenantHosts.entries()].find(([, host]) => host === parsed.hostname)
  if (kind || branded) {
    const src = branded ? { kind: 'recruitee', slug: branded[0] } : board(parsed.href)
    const [, tenant, part, id] = parsed.pathname.split('/')
    const key =
      src.kind === 'greenhouse'
        ? tenant === 'embed'
          ? parsed.searchParams.get('token')
          : part === 'jobs'
            ? id
            : ''
        : src.kind === 'recruitee'
          ? tenant === 'o'
            ? part
            : ''
          : src.kind === 'smartrecruiters'
            ? tenant !== 'oneclick-ui' && part?.split('-')[0]
            : part
    if (!key || !token.test(key))
      throw problem('That link doesn’t open a single job. Open the job’s own page and copy its link.', 'link')
    const { latest } = await fetchPosting({ ...src, key }, load)
    return { ...latest, imported: true }
  }
  // Never fetch arbitrary links or let the form driver navigate to them.
  if (!clean(title)) throw Error('FieldApply can’t read this site. Add the job’s title to track it here.')
  if (parsed.href.length > 2048) throw problem('That link is too long to keep. Use a shorter one.', 'link')
  // Only drop what is surely tracking. On many sites "ref" or "source" is the vacancy itself.
  const tracking = /(^|\.)linkedin\.com$/.test(parsed.hostname)
    ? /^(utm_.*|refId|trackingId|trk|eBP)$/i
    : /^(utm_.*|gh_src|fbclid|gclid|msclkid)$/i
  for (const key of [...parsed.searchParams.keys()]) if (tracking.test(key)) parsed.searchParams.delete(key)
  const key = hash(parsed.href).slice(0, 24)
  const job = {
    id: 'manual:' + key,
    slug: 'saved',
    key,
    kind: 'manual',
    url: parsed.href,
    title: clean(title).slice(0, 200),
    company: clean(company || parsed.hostname).slice(0, 120),
    location: clean(location).slice(0, 150),
    description: '',
    mode: '',
    imported: true,
    manualOnly: true,
  }
  return { ...job, version: jobVersion(job) }
}
