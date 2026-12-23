import { alsoNamed, catalog, clean, contains, list, states, statesIn, within } from './catalog.mjs'
import { createHash } from 'node:crypto'

export const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export { clean, list, states }
export const norm = (value) =>
  clean(value)
    .toLowerCase()
    .replace(/[\s*]+$/, '')
export const presets = {
  ...catalog,
  clinical: {
    name: 'Clinical social work',
    titles:
      'LCSW, LCSW-C, LICSW, Licensed Clinical Social Worker, Social Worker, Social Work Clinician, Therapist, Behavioral Health Clinician, Mental Health Counselor',
    exclude:
      'physical therapist, occupational therapist, speech therapist, massage therapist, respiratory therapist, radiation therapist, psychiatrist, nurse practitioner, art therapist, behavior technician',
    boards:
      'greenhouse:talkspacetherapist\ngreenhouse:blackbirdhealth\ngreenhouse:moodhealth\ngreenhouse:prosperhealth\ngreenhouse:compasshealthcenter\ngreenhouse:octave\nashby:bravehealth\nlever:lifestance',
  },
  engineering: {
    name: 'Software engineering',
    titles: 'Software Engineer, Developer, Backend, Frontend, Full Stack',
    exclude: 'Sales Engineer',
    boards: 'greenhouse:stripe\nashby:linear\nlever:palantir',
  },
  operations: {
    name: 'Business operations',
    titles: 'Business Operations, Operations Manager, Operations Associate, Program Manager',
    exclude: '',
    boards: 'greenhouse:stripe\nashby:ramp\nlever:palantir',
  },
  custom: { name: 'Custom search', titles: '', exclude: '', boards: '' },
}
export function newProfile(field = 'clinical') {
  const { titles, exclude, boards } = presets[field]
  return {
    field,
    titles,
    exclude,
    boards,
    locations: '',
    workMode: 'Any',
    first: '',
    last: '',
    email: '',
    phone: '',
    city: '',
    residence: '',
    country: '',
    linkedin: '',
    credentials: [],
    allowExact: false,
    daily: 3,
    licenseRequired: field === 'clinical',
  }
}
// Only extend the starter board list. Custom searches and saved boards stay as configured.
export function starterProfile(field = 'general', titles = '', locations = '') {
  const profile = newProfile(field)
  if (clean(titles)) profile.titles = titles
  profile.locations = locations
  if (field === 'general' && clean(titles)) {
    const queries = list(titles)
      .filter((q) => q !== '*')
      .flatMap((q) => [q, ...alsoNamed(q)])
    const extra = Object.values(presets)
      .filter((p) =>
        list(p.titles).some(
          (phrase) => phrase !== '*' && queries.some((q) => contains(q, phrase) || contains(phrase, q)),
        ),
      )
      .map((p) => p.boards)
    profile.boards = list([profile.boards, ...extra].join('\n'))
      .slice(0, 30)
      .join('\n')
  }
  return profile
}
// The field tells the page which box to point at.
const refuse = (message, field) => Object.assign(Error(message), { field })
const lists = { titles: 'job titles', exclude: 'words to skip', locations: 'locations', boards: 'employers' }
export function sanitizeProfile(raw) {
  if (!Object.hasOwn(presets, raw.field)) throw Error('Choose a search type.')
  const p = newProfile(raw.field)
  // The name in the order the person writes it. Left out when they don't need it.
  if (clean(raw.full)) p.full = ''
  for (const k of Object.keys(p))
    if (typeof p[k] === 'string') {
      p[k] = String(raw[k] ?? '').trim()
      // Never shorten what someone typed. Half a list or half a phrase searches for something else.
      if (p[k].length > (lists[k] ? 20000 : 900))
        throw refuse(
          lists[k]
            ? `That’s more ${lists[k]} than FieldApply can keep. Remove some, then save again.`
            : 'One of your details is too long. Shorten it, then save again.',
          k,
        )
    }
  p.licenseRequired = p.field === 'clinical' || raw.licenseRequired === true
  p.allowExact = raw.allowExact === true
  p.daily = Math.max(1, Math.min(20, Math.floor(Number(raw.daily) || 3)))
  if (!['Any', 'Remote', 'Hybrid', 'On-site'].includes(p.workMode))
    throw Error('Invalid workplace selection.')
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email))
    throw refuse('Enter a full email address, like name@example.com.', 'email')
  if (p.phone && !isPhone(p.phone))
    throw refuse('Enter a phone number with at least 7 digits, like +1 202 555 0143.', 'phone')
  p.credentials = (raw.credentials ?? [])
    .slice(0, 30)
    .map((c) => ({
      type: initials(clean(c.type).toUpperCase()).slice(0, 60),
      state: clean(c.state).toUpperCase(),
      expires: clean(c.expires),
      active: c.active === true,
      independent: c.independent === true,
    }))
    .filter((c) => c.type || c.state || c.expires)
  for (const c of p.credentials) {
    if (!c.type || !(c.state in states) || !isDate(c.expires))
      throw refuse(
        'Each license needs its exact name, issuing state and expiration date.',
        !c.type ? 'type' : c.state in states ? 'expires' : 'state',
      )
    if (c.expires < '2000')
      throw refuse(
        `Check the expiration year of your ${c.type}. Write all four digits, like ${today().slice(0, 4)}.`,
        'expires',
      )
  }
  return p
}
// Postings use the initials, so a license written out in full is kept as its initials.
const spelled = {
  'LICENSED CLINICAL SOCIAL WORKER': 'LCSW',
  'LICENSED INDEPENDENT CLINICAL SOCIAL WORKER': 'LICSW',
  'LICENSED INDEPENDENT SOCIAL WORKER': 'LISW',
  'LICENSED SPECIALIST CLINICAL SOCIAL WORKER': 'LSCSW',
  'LICENSED MASTER SOCIAL WORKER': 'LMSW',
}
function initials(type) {
  const plain = /^\p{L}(\.\p{L})+\.?(-\p{L}+)*$/u.test(type) ? type.replaceAll('.', '') : type
  const [, name, short] = plain.match(/^(.*?)(?: \(([^)]*)\))?$/)
  return spelled[name] && (!short || short === spelled[name]) ? spelled[name] : plain
}
// People write phone numbers in many ways. Words and email addresses are not among them.
function isPhone(s) {
  const number = s.replace(/\s*(?:ext\.?|extension|x|#)\s*\d+$/i, '')
  return !/[\p{L}@]/u.test(number) && (number.match(/\p{Nd}/gu) ?? []).length >= 7
}
function isDate(s) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  )
}
export const today = () => new Date().toLocaleDateString('sv-SE')
const clinical = /^(LCSW(-C)?|LICSW|LISW(-CP|-S)?|LSCSW|LCSW-S|CSW-PIP|LMSW-C|LMSW|LCSW-R|LICSW-S)$/
export const active = (p, day = today()) => p.credentials.filter((c) => !licenseIssue(p, c, day))
// Why a saved license doesn't count, worded to follow "This license".
export function licenseIssue(p, c, day = today()) {
  if (!isDate(c.expires)) return 'needs an expiration date'
  if (c.expires < day)
    return (
      'expired on ' +
      new Date(c.expires).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
    )
  if (c.active !== true) return 'isn’t marked as active and in good standing'
  if (p.field !== 'clinical') return ''
  if (!clinical.test(c.type)) return 'isn’t a type FieldApply recognizes, so use its initials, like LCSW'
  return c.independent === true ? '' : 'isn’t marked as licensed to practice independently'
}
export function missing(p, resume) {
  const issues = []
  const empty = [
    ['first name', p.first],
    // Someone with one name enters it as their first name and their full name.
    ['last name', p.last || p.full],
    ['email', p.email],
    ['phone', isPhone(p.phone)],
  ].filter(([, value]) => !value)
  if (empty.length)
    issues.push(
      'name, email and phone' +
        (empty.length < 4 ? ` (${empty.map(([name]) => name).join(', ')} missing)` : ''),
    )
  if (!resume) issues.push('a PDF résumé')
  if (!list(p.titles).length) issues.push('job titles')
  if (!list(p.boards).length) issues.push('at least one employer board')
  if (p.licenseRequired && !active(p).length) {
    const [saved] = p.credentials
    issues.push(
      (p.field === 'clinical' ? 'a current, independently held clinical license' : 'a current license') +
        (saved ? ` (your ${states[saved.state]} ${saved.type} ${licenseIssue(p, saved)})` : ''),
    )
  }
  return issues
}
const codes = Object.keys(states),
  named = Object.values(states)
const statePatterns = [...named]
  .sort((a, b) => b.length - a.length)
  .map((n) => [n, new RegExp('\\b' + n + '\\b', 'ig')])
// Every state a text could mean. It reads too much on purpose, so it may only add a check, never remove one.
function mentions(text) {
  // Prefer full names; state initials are case sensitive. Do not turn "in" into Indiana.
  const found = new Set()
  let rest = String(text ?? '')
  for (const [name, pattern] of statePatterns) {
    rest = rest.replace(pattern, () => {
      found.add(codes[named.indexOf(name)])
      return ' '
    })
  }
  for (const token of rest.match(/\b[A-Z]{2}\b/g) ?? []) if (codes.includes(token)) found.add(token)
  return [...found]
}
// These initials are also words, degrees or job titles, so they need a place or a license beside them.
const unclear = 'AL|AR|CO|CT|DE|HI|ID|IN|LA|MA|MD|ME|MI|MS|MT|ND|NE|OK|OR|PA|VA'
const nearby = [
  // licensed in MA, license for the state of ME
  `(?<=\\b(?:[Ll]icen[sc]\\w*|[Cc]redential\\w*|[Rr]egist\\w+|LCSW|LICSW|LMSW|LISW|RN)(?:-C)? (?:in|for|from|by)(?: the)?(?: [Ss]tate of)? )(?:${unclear})\\b`,
  `(?<=\\b[Ss]tate of )(?:${unclear})\\b`,
  // an active MA license, MD LCSW-C
  `(?<=\\b(?:an?|[Aa]ctive|[Cc]urrent|[Vv]alid|[Uu]nrestricted|[Yy]our|[Tt]he) )(?!MD|PA)(?:${unclear})(?=[ -](?:[Ss]tate )?[Ll]icen[sc])`,
  `\\b(?!OR|IN|ME|HI|OK)(?:${unclear})(?= (?:LCSW|LICSW|LMSW|LISW|RN)\\b)`,
  // LICSW (MA)
  `(?<=\\b(?:[Ll]icen[sc]\\w*|LCSW|LICSW|LMSW|LISW|RN)(?:-C)? \\()(?:${unclear})(?=\\))`,
  // Boston, MA but not Psychology, MA or PhD
  `(?<=\\b\\p{Lu}[\\p{L}’'-]*\\p{Ll}, )(?:${unclear})\\b(?!,? (?:or|and|/) |,? (?:in|degree)\\b)`,
  // NY, NJ or CT
  `(?<=<[A-Z]{2}>(?:,|,? (?:or|and|&)| ?/) ?)(?:${unclear})\\b(?! [A-Z]{2}\\b)`,
  `\\b(?:${unclear})(?=(?:,|,? (?:or|and|&)| ?/) ?<[A-Z]{2}>)`,
].map((source) => new RegExp(source, 'gu'))
// The states a posting names. "Sure" leaves out initials that could mean something else.
export function regions(text, sure = false) {
  let rest = String(text ?? '')
    .replace(/[<>]/g, ' ')
    .replace(/\b[Ww]ashington,?\s+[Dd][Cc]\b|\b(?:[Ww]ashington,?\s+)?(?:[Dd]\.\s?[Cc]\.|DC\b)/g, '<DC>')
  for (const [name, pattern] of statePatterns) rest = rest.replace(pattern, `<${codes[named.indexOf(name)]}>`)
  rest = rest.replace(/(?<!<)\b[A-Z]{2}\b/g, (code) =>
    codes.includes(code) && !unclear.split('|').includes(code) ? `<${code}>` : code,
  )
  for (let last = sure ? rest : ''; rest !== last;) {
    last = rest
    for (const pattern of nearby) rest = rest.replace(pattern, '<$&>')
  }
  return [...new Set([...rest.matchAll(/<([A-Z]{2})>/g)].map(([, code]) => code))]
}
// Wording that leaves a way in without the license today. The person decides whether it fits them.
const otherwise =
  /willing|license sponsorship|eligible (?:to (?:obtain|become|be)|for (?:\w+ ){0,4}licen[sc])|licen[sc](?:e|ure)[- ]eligible|obtain(?:ing)? (?:[\w-]+ ){0,5}licen[sc]|reciproc|endorsement|\bcompact\b|\bin (?:the )?process\b/i
export function assess(p, j) {
  const title = clean(j.title),
    body = clean(j.description),
    loc = clean(j.location)
  const titles = list(p.titles)
  if (!titles.length || list(p.exclude).some((x) => contains(title, x))) return null
  const licensedText = /\b(?:LCSW|LICSW|LISW|LSCSW|licensed clinical social worker)\b/i
  const named = titles.find((t) => t !== '*' && contains(title, t))
  const similar =
    !named && !titles.includes('*') && titles.find((t) => alsoNamed(t).some((name) => contains(title, name)))
  const direct = named || similar || (titles.includes('*') ? 'All titles' : '')
  if (
    !direct &&
    !(
      p.field === 'clinical' &&
      titles.some((t) => licensedText.test(t)) &&
      licensedText.test(body) &&
      /\b(case manager|care manager|counselor|clinician|psychotherapist|behavioral health|social work)\b/i.test(
        title,
      )
    )
  )
    return null
  const work =
    j.mode ||
    (/hybrid/i.test(loc + ' ' + title)
      ? 'Hybrid'
      : /\bremote\b/i.test(loc + ' ' + title)
        ? 'Remote'
        : /on[- ]?site|in[- ]person/i.test(loc + ' ' + title)
          ? 'On-site'
          : '')
  if (p.workMode !== 'Any' && work && p.workMode !== work) return null
  if (list(p.locations).length && !within(p.locations, loc)) return null
  const where = statesIn(loc)
  const checks = []
  if (titles.includes('*')) checks.push('Confirm this role is a match for your broad search.')
  if (similar)
    checks.push(`This title goes by another name than “${similar}”. Confirm it’s the work you want.`)
  if (j.imported) checks.push('Review this individually saved role before sending.')
  if (j.kind === 'recruitee') checks.push('Check the employer and destination of this Recruitee application.')
  if (!body || !loc) checks.push('Confirm the job details and location before applying.')
  if (!work && p.workMode !== 'Any') checks.push('Confirm workplace arrangement.')
  if (p.field === 'clinical' && !licensedText.test(title + ' ' + body))
    checks.push('Confirm this employer accepts your social work credential.')
  // Geography, title and license jurisdiction are separate. Never infer one from another.
  const evidence = body
    .split(/(?<=[.!?;])\s+|\s+[•|]\s+/)
    .filter((s) => /\blicens(?:e[ds]?|ure|ing)\b|\b(?:LCSW|LICSW|LSCSW)\b/i.test(s))
  const jurisdictions = [...new Set(evidence.flatMap((s) => regions(s)))]
  const possible = new Set(evidence.flatMap(mentions))
  const valid = active(p)
  let blocked = ''
  if (p.licenseRequired) {
    if (!valid.length)
      blocked =
        p.field === 'clinical'
          ? 'Add a current independent clinical license in Profile & search.'
          : 'Add an active, unexpired license in your profile.'
    else if (
      jurisdictions.length === 1 &&
      !valid.some((c) => c.state === jurisdictions[0] || possible.has(c.state)) &&
      evidence.some(
        (s) => regions(s).length && /required|must (have|hold)|active|current license/i.test(s),
      ) &&
      !otherwise.test(body)
    ) {
      blocked =
        `The listing appears to require ${/^[AIO]/.test(states[jurisdictions[0]]) ? 'an' : 'a'} ` +
        states[jurisdictions[0]] +
        ' license. Check your profile or apply manually.'
    }
    if (jurisdictions.length !== 1) checks.push('Check the required licensing jurisdiction in the posting.')
    else if (!blocked && !valid.some((c) => c.state === jurisdictions[0]))
      checks.push(
        'Posting references ' + states[jurisdictions[0]] + '. Check whether another license is accepted.',
      )
    if (!valid.some((c) => contains(title + ' ' + body, c.type)))
      checks.push('Verify that your exact license type is accepted.')
    // Opt-in only. A state in an address alone never proves eligibility, and neither do initials that
    // could mean something else.
    const exact = valid.some(
      (c) =>
        jurisdictions.length === 1 &&
        possible.size === 1 &&
        possible.has(c.state) &&
        c.state === jurisdictions[0] &&
        evidence.some(
          (sentence) =>
            regions(sentence, true).includes(c.state) &&
            sentence
              .toUpperCase()
              .split(/[^A-Z0-9-]+/)
              .includes(c.type) &&
            /required|must (have|hold)|active/i.test(sentence),
        ),
    )
    const ambiguous =
      [...mentions(loc), ...mentions(title)].some((s) => !jurisdictions.includes(s)) ||
      /years?.{0,30}experience|experience.{0,30}years?|supervisor|bilingual|clearance|certification|malpractice|credentialing|\bNPI\b|must reside|additional license|multiple states|post[- ]licensure/i.test(
        title + ' ' + body,
      )
    if (!p.allowExact || !exact || ambiguous)
      checks.push(
        'Confirm that you meet the license, experience and other required qualifications for this role.',
      )
  } else if (
    evidence.length ||
    licensedText.test(title + ' ' + body) ||
    /\b(credential|certification|certified|clearance|registered|licensed)\b/i.test(title + ' ' + body)
  ) {
    checks.push('Check potential credential or clearance requirements.')
  }
  const score =
    (direct ? 2 : 0) +
    (p.field === 'clinical' && licensedText.test(title) ? 3 : 0) +
    (valid.some((c) => jurisdictions.includes(c.state)) ? 6 : 0) +
    (valid.some((c) => where.includes(c.state)) ? 3 : 0)
  return {
    score,
    mode: work,
    checks,
    blocked,
    jurisdictions,
    evidence: evidence.slice(0, 4).map((s) => s.slice(0, 550)),
    match: direct || 'Clinical credential in description',
  }
}
export const jobVersion = (j) => hash([j.id, j.title, j.company, j.location, j.description, j.url, j.mode])
export const profileVersion = (a) => hash([a.id, a.profile, a.resume?.sha, active(a.profile)])
export const terminal = new Set(['submitted', 'uncertain', 'submitting', 'external', 'skipped'])
export function refreshMatch(a, j) {
  const fit =
    assess(a.profile, j) ||
    (j.imported && assess({ ...a.profile, titles: '*', exclude: '', locations: '', workMode: 'Any' }, j))
  if (fit && j.manualOnly) {
    fit.checks.push('This employer requires application on its own site.')
    fit.blocked = 'Manual application only. Use the original posting and mark it applied when done.'
  }
  if (!fit) return { blocked: 'Outside your search settings.', checks: [], score: -1 }
  return fit
}
