import { isState, isUS } from './catalog.mjs'
import { hash, norm, profileVersion } from './domain.mjs'

// This allowlist is deliberately small. Name attributes like "email" on their
// own do not prove that a field is about the applicant rather than a reference.
const contact = new Map([
  ['first name', 'first'],
  ['given name', 'first'],
  ['last name', 'last'],
  ['family name', 'last'],
  ['full name', 'full'],
  ['name', 'full'],
  ['email', 'email'],
  ['email address', 'email'],
  ['e-mail', 'email'],
  ['phone', 'phone'],
  ['phone number', 'phone'],
  ['mobile phone', 'phone'],
  ['mobile phone number', 'phone'],
  ['city', 'city'],
  ['city of residence', 'city'],
  ['state of residence', 'residence'],
  ['country of residence', 'country'],
  ['what is your state of residence?', 'residence'],
  ['what us state do you currently reside in?', 'state'],
  ['which us state do you reside in?', 'state'],
  ['linkedin', 'linkedin'],
  ['linkedin profile', 'linkedin'],
  ['linkedin url', 'linkedin'],
])
export const protectedQuestion = (s) =>
  /licen[cs]|lcsw|licsw|lmsw|credential|certif|supervisi|independent|degree|experience|\bnpi\b|liability|malpractice|insur|attest|acknowledg|please confirm|agree|authoriz|eligible|eligibility|consent|signatur|disclos|disciplin|sponsorship|exam|\byears?\b|trained|proficien|fluent|background check|clearance|registered|education|good standing|qualified/i.test(
    s,
  )
export function formSnapshot(a, j, fields) {
  return hash([
    profileVersion(a),
    j.version,
    fields.map(({ key, label, type, options, required, multiple, help }) => [
      key,
      label,
      type,
      options,
      required,
      multiple,
      help,
    ]),
  ])
}
function valid(field, value) {
  if (field.multiple)
    return Array.isArray(value) && value.length > 0 && value.every((x) => field.options.includes(x))
  if (typeof value !== 'string' || !value.trim() || value.length > 12000) return false
  return !field.options.length || field.options.includes(value)
}
function known(p, key) {
  if (key === 'full') return p.full || (p.first && p.last && p.first + ' ' + p.last)
  // Galicia, or Georgia the country, is no answer to a question about US states.
  if (key === 'state') return isState(p.residence) && (!p.country || isUS(p.country)) ? p.residence : ''
  return p[key]
}
// What the employer's page would refuse, said while the person can still change it.
function refused({ type, limits = {} }, value) {
  const { min, max, minlength, maxlength } = limits
  if (type === 'number') {
    if (!Number.isFinite(Number(value))) return 'needs a number'
    if (min && Number(value) < Number(min)) return 'can’t be less than ' + min
    if (max && Number(value) > Number(max)) return 'can’t be more than ' + max
  } else if (type === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'needs a date'
    if (min && value < min) return 'can’t be before ' + min
    if (max && value > max) return 'can’t be after ' + max
  } else if (maxlength && value.length > maxlength)
    return `can be at most ${maxlength} characters. Yours has ${value.length}`
  else if (minlength && value.length < minlength) return `needs at least ${minlength} characters`
  return ''
}
export function plan(a, j, fields) {
  const sig = formSnapshot(a, j, fields)
  // After a failed attempt the answers come up again, because one of them may be the reason.
  const previous = j.status !== 'manual' && j.approval?.signature === sig ? j.approval.values : {}
  const ask = [],
    fill = [],
    left = [],
    issues = []
  // Optional and not something FieldApply knows. The person is told instead of asked.
  const skip = ({ label, type }) => left.push({ label: label || 'A question without a label', type })
  let resumes = 0
  for (const f of fields) {
    const title = norm(f.label)
    if (f.type === 'file') {
      if (f.resume) {
        resumes++
        fill.push({ ...f, source: 'résumé' })
      } else if (f.required) issues.push('Additional attachment needed: ' + f.label)
      else skip(f)
      continue
    }
    if (f.type === 'unsupported' || !title || title === 'untitled') {
      if (f.required || f.type === 'unsupported')
        issues.push('Unrecognized control: ' + (f.label || 'no label'))
      else skip(f)
      continue
    }
    const key = contact.get(title)
    const value = key && known(a.profile, key)
    if (
      key &&
      value &&
      (['text', 'email', 'tel', 'url', 'select'].includes(f.type) ||
        (f.type === 'combo' && f.options.length)) &&
      valid(f, value) &&
      !refused(f, value) &&
      !f.help &&
      !/reference|emergency|supervisor|manager|referr|guardian|school|previous|secondary|alternate|licen[cs]|credential|other/i.test(
        f.key,
      )
    ) {
      fill.push({ ...f, value, source: 'profile' })
      continue
    }
    const personal = protectedQuestion(f.label + ' ' + f.help)
    if (!f.required && (!personal || f.type === 'toggle')) {
      skip(f)
      continue
    }
    const answer = Object.hasOwn(previous, f.key) ? previous[f.key] : undefined
    if (valid(f, answer) && !refused(f, answer)) {
      fill.push({ ...f, value: answer, source: 'your answer' })
    } else if (!f.required && answer === null) {
      skip(f)
    } else {
      ask.push({ ...f, personal })
    }
  }
  if (resumes !== 1) issues.push('Expected a single identifiable résumé upload.')
  const repeated = new Set()
  for (const f of fields) {
    if (repeated.has(f.key)) issues.push('Ambiguous repeated control: ' + f.label)
    repeated.add(f.key)
  }
  for (const f of fields) {
    if (
      f.type !== 'file' &&
      f.populated &&
      !fill.some((x) => x.key === f.key) &&
      !ask.some((x) => x.key === f.key)
    ) {
      issues.push('A field has an unapproved default: ' + f.label)
    }
  }
  // The profile version tells a review made before a license expired from a changed form.
  return { signature: sig, profile: profileVersion(a), ask, fill, left, issues }
}
export function approval(review, values) {
  const exact = {}
  for (const f of review.ask) {
    const value = values[f.key]
    if (!f.required && (value === '' || value == null || (Array.isArray(value) && !value.length))) {
      exact[f.key] = null
      continue
    }
    if (!valid(f, value))
      throw Error(
        'Please answer “' + f.label + '” using one of the available choices or your own exact answer.',
      )
    const reason = refused(f, value)
    if (reason) throw Error(`“${f.label}” ${reason}.`)
    exact[f.key] = value
  }
  return { signature: review.signature, values: exact }
}
