// These are editable starting points, not a complete index of employers.
const common =
  'greenhouse:airbnb\ngreenhouse:doordashusa\ngreenhouse:hellofresh\ngreenhouse:oscar\ngreenhouse:figma\nashby:ramp\nsmartrecruiters:Eurofins'
function preset(name, titles, boards, exclude = '') {
  return { name, titles, boards: boards.split(' ').join('\n'), exclude }
}
export const catalog = {
  general: preset('All fields', '*', common),
  design: preset(
    'Design & creative',
    'Designer, Illustrator, Art Director, Content Design, UX Research',
    'greenhouse:figma greenhouse:airbnb greenhouse:duolingo greenhouse:reddit ashby:linear',
  ),
  marketing: preset(
    'Marketing & communications',
    'Marketing, Brand, Communications, Copywriter, Content, Public Relations, Social Media',
    'greenhouse:duolingo greenhouse:reddit greenhouse:toast greenhouse:harrys ashby:ramp recruitee:channable',
  ),
  sales: preset(
    'Sales & customer success',
    'Sales, Customer Success, Account Executive, Account Manager, Customer Support, Partnerships',
    'greenhouse:toast greenhouse:mongodb greenhouse:datadog ashby:ramp recruitee:channable',
  ),
  finance: preset(
    'Finance & accounting',
    'Finance, Financial, Accounting, Accountant, Treasury, Audit, Controller, Payroll, Tax',
    'greenhouse:stripe greenhouse:sofi greenhouse:robinhood ashby:ramp',
  ),
  people: preset(
    'Human resources',
    'Human Resources, People Operations, People Partner, Recruiting, Recruiter, Talent, HR, Compensation',
    'greenhouse:hellofresh greenhouse:oscar greenhouse:doordashusa greenhouse:airbnb recruitee:jobs',
  ),
  health: preset(
    'Healthcare & research',
    'Nurse, Medical, Care Manager, Patient, Physician, Clinician, Clinical, Laboratory, Scientist, Therapist',
    'greenhouse:oscar greenhouse:honor greenhouse:blackbirdhealth greenhouse:compasshealthcenter smartrecruiters:Eurofins',
  ),
  retail: preset(
    'Retail & hospitality',
    'Retail, Store Manager, Sales Associate, Cook, Chef, Hospitality, Front Desk, Housekeeping, Server, Guest',
    'greenhouse:everlane greenhouse:peloton greenhouse:hellofresh smartrecruiters:AccorHotel',
  ),
  logistics: preset(
    'Logistics & manufacturing',
    'Logistics, Warehouse, Supply Chain, Technician, Production, Manufacturing, Maintenance, Driver',
    'greenhouse:hellofresh greenhouse:peloton greenhouse:doordashusa smartrecruiters:Eurofins',
  ),
  product: preset(
    'Product & data',
    'Product Manager, Product Lead, Data Scientist, Analyst, Business Intelligence, Data Engineer',
    'greenhouse:airbnb greenhouse:figma greenhouse:stripe ashby:linear ashby:ramp',
  ),
  education: preset(
    'Education & training',
    'Teacher, Teaching, Education, Learning, Instructor, Training, Tutor, Curriculum',
    'greenhouse:duolingo greenhouse:compasshealthcenter smartrecruiters:JobsForHumanity',
  ),
}

// Everything below is also served to the browser as /catalog.js, so the chips a person sees
// and the words the server matches can't drift apart. Keep this file free of imports.
export const clean = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
const cut = (value, at) =>
  String(value ?? '')
    .split(at)
    .map(clean)
    .filter(Boolean)
// Commas and semicolons as every keyboard writes them.
export const list = (value) => [...new Set(cut(value, /[,;\n，；、،؛]/))]
const spelled = { ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', '’': "'", '‘': "'" }
// Zürich and Zurich, or O’Brien and O'Brien, are the same words to the person typing them.
export const fold = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[øłđßæœı’‘]/g, (c) => spelled[c])
// The same few words and places are compared with thousands of jobs.
function remember(make) {
  const seen = new Map()
  return (value) => {
    if (!seen.has(value)) {
      if (seen.size > 5000) seen.clear()
      seen.set(value, make(value))
    }
    return seen.get(value)
  }
}
const pattern = remember((term) => {
  const word = fold(clean(term))
  if (!word) return null
  // Latin words need a gap around them. Chinese, for example, is written without one.
  const edge = (c, rule) => (c > '\x7f' ? '' : rule)
  const body = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+')
  return new RegExp(edge(word[0], '(?:^|[^a-z0-9])') + body + edge(word.at(-1), '(?=$|[^a-z0-9])'))
})
export const contains = (text, term) => !!pattern(term)?.test(fold(text))

// Other names for the same job. A registered nurse is a nurse, but not every nurse is
// registered, so a search for RN never brings in the rest.
const aliases = {
  rn: ['registered nurse', 'registered nurses'],
  'registered nurse': ['rn', 'registered nurses'],
  'registered nurses': ['rn', 'registered nurse'],
  nurse: ['nurses', 'nursing', 'rn'],
  nurses: ['nurse', 'nursing', 'rn'],
  nursing: ['nurse', 'nurses', 'rn'],
}
export const alsoNamed = (term) => aliases[fold(clean(term))] ?? []

// ---- Places

const named =
  'Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming'.split(
    ',',
  )
const codes =
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' ',
  )
export const states = Object.fromEntries(codes.map((c, i) => [c, named[i]]))
const provinces = {
  AB: 'Alberta',
  BC: 'British Columbia',
  MB: 'Manitoba',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia',
  ON: 'Ontario',
  PE: 'Prince Edward Island',
  QC: 'Quebec',
  SK: 'Saskatchewan',
}
const alsoCalled = {
  US: 'USA, United States of America, America',
  GB: 'England, Scotland, Wales, Northern Ireland, Great Britain',
  AE: 'UAE',
  CZ: 'Czech Republic',
  HK: 'Hong Kong',
  KR: 'Korea',
  TR: 'Turkey',
}
// Large cities only. They tell Toronto, CA from San Francisco, CA, and the list
// "Boston, New York" from the place "Albany, New York".
const homes = {
  'US-AZ': 'Phoenix',
  'US-CA': 'San Francisco, Los Angeles, San Diego, San Jose, Sacramento',
  'US-CO': 'Denver',
  'US-FL': 'Miami, Orlando, Tampa',
  'US-GA': 'Atlanta',
  'US-IL': 'Chicago',
  'US-IN': 'Indianapolis',
  'US-LA': 'New Orleans',
  'US-MA': 'Boston',
  'US-MD': 'Baltimore',
  'US-ME': 'Portland',
  'US-MI': 'Detroit',
  'US-MN': 'Minneapolis',
  'US-NV': 'Las Vegas',
  'US-NY': 'New York City, NYC, Brooklyn',
  'US-OR': 'Portland',
  'US-PA': 'Philadelphia, Pittsburgh',
  'US-TN': 'Nashville',
  'US-TX': 'Austin, Dallas, Houston, San Antonio, Portland',
  'US-UT': 'Salt Lake City',
  'US-WA': 'Seattle, Vancouver',
  'US-WI': 'Milwaukee',
  AR: 'Buenos Aires, Cordoba, Rosario',
  AU: 'Sydney, Melbourne',
  CA: 'Toronto, Montreal, Vancouver, Ottawa, Calgary, Edmonton, Winnipeg, Mississauga, Halifax, London',
  CO: 'Bogota, Medellin, Cali',
  DE: 'Berlin, Munich, Munchen, Hamburg, Frankfurt, Cologne, Koln, Stuttgart, Dusseldorf, Leipzig',
  ES: 'Madrid, Barcelona',
  FR: 'Paris',
  GB: 'London, Manchester, Edinburgh',
  ID: 'Jakarta, Bandung, Surabaya',
  IE: 'Dublin',
  IL: 'Tel Aviv, Haifa, Jerusalem, Herzliya',
  IN: 'Bengaluru, Bangalore, Mumbai, Delhi, New Delhi, Hyderabad, Chennai, Pune, Kolkata, Gurgaon, Gurugram, Noida, Ahmedabad',
  JP: 'Tokyo',
  MA: 'Casablanca, Rabat, Marrakesh',
  NL: 'Amsterdam',
}
// Region names and codes lead to ids such as US-MA, CA-ON or DE. Some have two readings.
const key = (value) => fold(clean(value)).replace(/\./g, '').replace(/^the /, '')
const regions = new Map(),
  english = new Map(),
  cities = new Map()
const add = (map, name, id) => map.set(key(name), [...new Set([...(map.get(key(name)) ?? []), id])])
for (const [prefix, all] of [
  ['US-', states],
  ['CA-', provinces],
])
  for (const [code, name] of Object.entries(all))
    for (const map of [regions, english]) for (const word of [code, name]) add(map, word, prefix + code)
// Country names come with Node and the browser, in the languages people are likely to use.
for (const language of ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'sv', 'da']) {
  const names = new Intl.DisplayNames(language, { type: 'region', fallback: 'none' })
  for (let i = 0; i < 26 * 26; i++) {
    const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26))
    const name = names.of(code)
    if (!name) continue
    const { region } = new Intl.Locale('und-' + code)
    for (const map of language === 'en' ? [regions, english] : [regions])
      for (const word of [code, name]) add(map, word, region)
  }
}
for (const [id, names] of Object.entries(alsoCalled))
  for (const name of names.split(', ')) for (const map of [regions, english]) add(map, name, id)
for (const [id, names] of Object.entries(homes)) for (const name of names.split(', ')) add(cities, name, id)

// Lebanon, NH is a city, not the country followed by New Hampshire.
for (const town of ['lebanon', 'jordan', 'peru']) english.delete(town)

const read = (part) => regions.get(key(part)) ?? []
const american = (id) => id.startsWith('US-')
export const isState = (name) => read(name).some(american)
export const isUS = (country) => read(country).includes('US')
const related = (a, b) => a === b || a.startsWith(b + '-') || b.startsWith(a + '-')
const meet = (some, others) => some.some((a) => others.some((b) => related(a, b)))
const settle = (ids, known) => {
  const sure = ids.filter((id) => meet([id], known))
  return sure.length ? sure : ids
}
const homeOf = (city) => cities.get(key(city)) ?? []

// Decides whether the words after a comma say where the place before them is. Returns the
// region they mean, or nothing when they are the next place in the list.
function region({ parts: [city], at }, part) {
  const ids = read(part)
  if (!ids.length || /^(remote|hybrid|anywhere|on-?site)\b/i.test(city)) return
  // Boston, MA, USA
  if (at.length) return ids.some((id) => !id.includes('-') && meet([id], at)) ? at : undefined
  const own = english.get(key(city))
  if (own) {
    // California, USA and New York, NY are one place. Texas, Ohio are two.
    const same =
      key(city) === 'washington' && ids.includes('US-DC')
        ? ['US-DC']
        : ids.filter((id) => own.some((o) => o.startsWith(id + '-') || (o === id && city.length > 2)))
    return same.length ? same : undefined
  }
  const home = homeOf(city)
  const where = settle(ids, home)
  // A code always belongs to the city before it. A full name can also be the next place.
  if (part.length > 2 && !meet(where, home)) {
    const either = where.some((id) => ['US-NY', 'US-WA'].includes(id))
    if (where.some((id) => ['SG', 'HK', 'LU', 'MC'].includes(id))) return
    if (home.length && (either || !where.some(american) || home.every(american))) return
  }
  return where
}
function parse(text, posting = false) {
  const all = []
  const plain = String(text ?? '').replace(/\bWashington[,\s]+D\.?\s?C\b\.?/gi, 'Washington, DC')
  for (const line of cut(plain, /[;\n；؛]/)) {
    let last
    for (const part of cut(line, /[,，、،]/)) {
      let at = last && region(last, part)
      // Postings also write "Milan, MI, Italy". The country says what the code stands for.
      const code = posting && !at && last?.at.length && !last.at.includes('US') && last.parts.at(-1)
      if (/^[A-Z]{2}$/.test(code) && part.length > 2)
        at = !meet(last.at, homeOf(last.parts[0])) && read(part).filter((id) => !id.includes('-'))
      if (at?.length) {
        last.parts.push(part)
        last.at = at
      } else all.push((last = { parts: [part], at: [] }))
    }
  }
  return all.map((place) => ({ ...place, text: place.parts.join(', ') }))
}
// "Boston, MA, Texas" is two places. A semicolon or a new line always starts another one.
export const places = (text) => [...new Set(parse(text).map((place) => place.text))]

const anyState = new RegExp('\\b(' + [...named].sort((a, b) => b.length - a.length).join('|') + ')\\b', 'ig')
const anyCity = new RegExp(
  '(?<![a-z0-9])(' + [...cities.keys()].sort((a, b) => b.length - a.length).join('|') + ')(?![a-z0-9])',
  'g',
)
// Boards write places as "Austin, TX", "US-CA-Remote", "Boston / New York" and much else.
function areas(location) {
  return cut(location, /[;\n|/•·&]|\s(?:or|and)\s/i).flatMap((line) => {
    const nearby = [...key(line).matchAll(anyCity)].flatMap(([city]) => homeOf(city))
    // Without a sign of another country, a code such as DE is the state.
    const choose = (ids) => {
      const sure = settle(ids, nearby)
      return sure.some(american) ? sure.filter(american) : sure
    }
    const all = parse(line, true).map(({ parts, at, text }) => {
      // A copy, because these lists are shared and more places are added below.
      const ids = [...choose(at)]
      if (!ids.length || ids.includes('US')) {
        const words = [...text.matchAll(anyState)].map(([name]) => name)
        const rest = text.replace(anyState, ' ')
        words.push(...rest.split(/\s[-–—]\s|[()]/), ...(rest.match(/\b[A-Z]{2}\b/g) ?? []))
        ids.push(...words.flatMap((word) => choose(read(word))))
      }
      return { text, ids, home: homeOf(parts[0]) }
    })
    const around = all.flatMap(({ ids }) => ids)
    return all.map((area) => ({ ...area, around }))
  })
}
const known = remember(areas)
// The US states a posting's location names.
export const statesIn = (location) => [
  ...new Set(
    known(location)
      .flatMap(({ ids }) => ids)
      .filter(american)
      .map((id) => id.slice(3)),
  ),
]
// Whether a posting's location is in one of the places a person typed.
export function within(typed, location) {
  return parse(typed).some(({ parts: [city], at, text }) => {
    const own = read(city).filter(american)
    if (!at.length) {
      const state = own.length > 0 && statesIn(location).includes(own[0].slice(3))
      return state || (!Object.hasOwn(states, text.toUpperCase()) && contains(location, text))
    }
    // California, USA means the state. New York, NY means the city.
    const whole = at.includes('US-DC') ? at : at.every((id) => !id.includes('-')) ? read(city) : []
    return known(location).some(({ text, ids, home, around }) => {
      if (!contains(text, city) && !ids.some((id) => whole.includes(id))) return false
      // A city listed without its state still counts, unless something else rules it out.
      const says = [ids, home, around].find((x) => x.length)
      return !says || meet(says, at)
    })
  })
}
