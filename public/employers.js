// Board addresses are lowercase slugs. These are the names people recognize.
const names = {
  doordashusa: 'DoorDash',
  hellofresh: 'HelloFresh',
  oscar: 'Oscar Health',
  harrys: 'Harry’s',
  mongodb: 'MongoDB',
  sofi: 'SoFi',
  accorhotel: 'Accor Hotels',
  jobsforhumanity: 'Jobs for Humanity',
  blackbirdhealth: 'Blackbird Health',
  compasshealthcenter: 'Compass Health Center',
  talkspacetherapist: 'Talkspace',
  moodhealth: 'Mood Health',
  prosperhealth: 'Prosper Health',
  bravehealth: 'Brave Health',
  lifestance: 'LifeStance Health',
  jobs: 'Recruitee',
}
const platforms = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  recruitee: 'Recruitee',
  smartrecruiters: 'SmartRecruiters',
}
export function employer(source) {
  const [kind, slug = ''] = String(source).split(':')
  const key = slug.toLowerCase()
  const known = Object.hasOwn(names, key) && names[key]
  return {
    name: known || slug.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()) || String(source),
    platform: platforms[kind.toLowerCase()] || '',
  }
}
// A location often repeats the workplace, as in "Remote - United States" plus "Remote".
export function place(job) {
  const location = String(job.location || '').trim()
  const stated = job.mode && location.toLowerCase().includes(job.mode.toLowerCase())
  return [location, stated ? '' : job.mode].filter(Boolean).join(' · ')
}
// Stable color per employer so repeat companies are easy to spot in a long list.
export function tile(company) {
  const text = String(company || '?')
  let n = 0
  for (const c of text) n = (n * 31 + c.codePointAt(0)) % 997
  return { letter: (text.match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase(), tone: n % 6 }
}
const hosts = {
  'job-boards.greenhouse.io': 'greenhouse',
  'boards.greenhouse.io': 'greenhouse',
  'jobs.lever.co': 'lever',
  'jobs.ashbyhq.com': 'ashby',
  'jobs.smartrecruiters.com': 'smartrecruiters',
  'careers.smartrecruiters.com': 'smartrecruiters',
}
// Links to a form inside another page name the employer later, after a word of the platform's own.
function owner(kind, url) {
  const [first, second, name = ''] = url.pathname.split('/').slice(1)
  if (kind === 'greenhouse' && first === 'embed') return url.searchParams.get('for') ?? ''
  if (kind === 'smartrecruiters' && first === 'oneclick-ui') return second === 'company' ? name : ''
  return first
}
// Accepts what people copy from the address bar, or the short platform:employer form.
// The server checks the result again when the profile is saved.
export function readBoard(text) {
  const value = String(text).trim()
  const short = value.match(/^([a-z]+):([\w-]{1,180})$/i)
  if (short && Object.hasOwn(platforms, short[1].toLowerCase()))
    return short[1].toLowerCase() + ':' + short[2]
  let url
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value)
  } catch {
    url = null
  }
  const tenant = url?.hostname.match(/^([a-z0-9-]{1,63})\.recruitee\.com$/)
  if (tenant) return 'recruitee:' + tenant[1]
  const kind = Object.hasOwn(hosts, url?.hostname ?? '') && hosts[url.hostname]
  const slug = kind && owner(kind, url)
  if (kind && /^[\w-]{1,180}$/.test(slug)) return kind + ':' + slug
  const quoted = `“${value.length > 60 ? value.slice(0, 60) + '…' : value}”`
  if (slug === '')
    throw Error(
      `${quoted} doesn’t name an employer on a supported job board. Paste the link to the employer’s own list of jobs.`,
    )
  throw Error(
    `${quoted} isn’t from a supported job board. Look for greenhouse.io, lever.co, ashbyhq.com, recruitee.com or smartrecruiters.com in the address.`,
  )
}
