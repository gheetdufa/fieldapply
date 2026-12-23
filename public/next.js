import { inGroup } from './status.js'

export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

// The server decides what is missing. This only turns that answer into steps.
export function setupSteps(state) {
  const lacks = (text) => state.missing.some((item) => item.includes(text))
  // Name what is left once some of it is there: "Add your last name and phone".
  const lacking = (text) => {
    const [, left] = state.missing.find((item) => item.includes(text))?.match(/\((.+) missing\)/) || []
    return left && 'Add your ' + left.replace(/, (?=[^,]+$)/, ' and ')
  }
  const steps = [
    ['search', 'Choose job titles and employers', lacks('job titles') || lacks('employer board')],
    ['about', lacking('name, email') || 'Add your name, email and phone', lacks('name, email')],
    ['resume', 'Add your résumé', lacks('résumé')],
  ]
  if (state.profile.licenseRequired) steps.push(['licenses', 'Add a current license', lacks('license')])
  return steps.map(([section, label, todo]) => ({ section, label, done: !todo }))
}

// One suggestion at a time. Profile comes before review because saving a profile
// clears approvals, so answering questions first would mean answering them twice.
export function nextStep(state) {
  const count = (group) => state.jobs.filter((j) => inGroup(j, group)).length
  const of = (status) => state.jobs.filter((j) => j.status === status && inGroup(j, 'attention')).length
  const armed = !!state.id && state.armed === state.id
  const [waiting, ready, review] = ['attention', 'ready', 'review'].map(count)
  const steps = setupSteps(state).filter((step) => !step.done)
  const license = steps.find((step) => step.section === 'licenses')
  const held = count('blocked')
  // A license that is saved but doesn't count says why.
  const [, issue] = state.missing.find((item) => /licen[cs]e/.test(item))?.match(/\(your (.+)\)/) || []
  const reason = issue ? `Your ${issue}.` : 'FieldApply checks each posting against it.'
  const { stats = [] } = state
  if (!count('all') && stats.length && stats.every((s) => s.error))
    return {
      kind: 'clear',
      title: 'No employer could be reached',
      body: 'None of the job boards responded. Check your internet connection, then check for new jobs again.',
    }
  // Without a license every clinical match is on hold, so nothing else is worth doing first.
  if (license && held && !review && !waiting && !ready)
    return {
      kind: 'setup',
      title: plural(held, 'job') + (held === 1 ? ' is' : ' are') + ' waiting for your license',
      body: 'Clinical jobs stay on hold until you add a current license. ' + reason,
      act: 'section',
      key: 'licenses',
      label: license.label,
    }
  if (steps.length)
    return {
      kind: 'setup',
      title:
        steps.length === 1 ? 'One step left before you can apply' : 'Set up your profile to start applying',
      body:
        (count('all') ? 'Look through your matches and save the ones you like. ' : '') +
        'To apply, first ' +
        lower(steps[0].label) +
        '.' +
        (license === steps[0] && issue ? ' ' + reason : ''),
      act: 'section',
      key: steps[0].section,
      label: steps[0].label,
    }
  if (waiting) {
    const parts = [
      [of('questions'), 'to answer'],
      [of('manual'), 'to finish on the employer’s site'],
      [of('uncertain'), 'to confirm'],
    ].filter(([n]) => n)
    return {
      kind: 'attention',
      title: plural(waiting, 'job') + (waiting === 1 ? ' needs you' : ' need you'),
      body: parts.map(([n, text]) => n + ' ' + text).join(', ') + '.',
      act: 'review',
      key: 'attention',
      label: waiting === 1 ? 'Review it' : 'Review one by one',
    }
  }
  if (ready && !armed)
    return {
      kind: 'ready',
      title: plural(ready, 'job') + ' ready to send',
      body: 'Turn on auto-apply to send what you approved. You can pause at any moment.',
      act: 'enable',
      label: 'Turn on auto-apply',
    }
  if (review)
    return {
      kind: 'review',
      title: plural(review, 'match', 'matches') + ' to look through',
      body: 'Check a job’s form to see what it asks, then approve it or skip it.',
      act: 'review',
      key: 'review',
      label: 'Start reviewing',
    }
  const { stale, attempts, profile } = state
  if (stale)
    return {
      kind: 'clear',
      title: 'Your search changed',
      body: 'Check for new jobs to see what matches it now.',
    }
  if (armed && ready && attempts >= profile.daily)
    return {
      kind: 'clear',
      title: 'Done for today',
      body:
        'Today’s limit is used up. ' +
        (ready === 1 ? 'The job you approved goes' : `The ${ready} jobs you approved go`) +
        ' out tomorrow if FieldApply is running.',
    }
  return {
    kind: 'clear',
    title: armed ? 'Nothing needs you right now' : 'You’re all caught up',
    body: armed
      ? 'Auto-apply looks for new jobs every hour while FieldApply is running.'
      : 'Check for new jobs, or add more titles and employers to widen your search.',
  }
}
const lower = (text) => text[0].toLowerCase() + text.slice(1)
