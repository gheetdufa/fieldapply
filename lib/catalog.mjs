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
// Commas and semicolons as every keyboard writes them.
export const list = (value) => [
  ...new Set(
    String(value ?? '')
      .split(/[,;\n，；、،؛]/)
      .map(clean)
      .filter(Boolean),
  ),
]
const spelled = { ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', '’': "'", '‘': "'" }
// Zürich and Zurich, or O’Brien and O'Brien, are the same words to the person typing them.
export const fold = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[øłđßæœı’‘]/g, (c) => spelled[c])
export function contains(text, term) {
  const word = fold(clean(term))
  if (!word) return false
  // Latin words need a gap around them. Chinese, for example, is written without one.
  const edge = (c, rule) => (c > '\x7f' ? '' : rule)
  const pattern = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+')
  return new RegExp(edge(word[0], '(?:^|[^a-z0-9])') + pattern + edge(word.at(-1), '(?=$|[^a-z0-9])')).test(
    fold(text),
  )
}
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
