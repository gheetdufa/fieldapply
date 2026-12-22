import { inGroup } from './status.js'

export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

// The server decides what is missing. This only turns that answer into steps.
export function setupSteps(state) {
  const lacks = (text) => state.missing.some((item) => item.includes(text))
  const steps = [
    ['search', 'Choose job titles and employers', lacks('job titles') || lacks('employer board')],
    ['about', 'Add your name, email and phone', lacks('name, email')],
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
  if (steps.length)
    return {
      kind: 'setup',
      title:
        steps.length === 1 ? 'One step left before you can apply' : 'Set up your profile to start applying',
      body:
        'Look through your matches and save the ones you like. To apply, first ' +
        lower(steps[0].label) +
        '.',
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
  return {
    kind: 'clear',
    title: armed ? 'Nothing needs you right now' : 'You’re all caught up',
    body: armed
      ? 'Auto-apply looks for new jobs every hour while FieldApply is running.'
      : 'Check for new jobs, or add more titles and employers to widen your search.',
  }
}
const lower = (text) => text[0].toLowerCase() + text.slice(1)
