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
  const known = names[slug.toLowerCase()]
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
