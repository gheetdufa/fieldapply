import { demo } from './store.js'

export const statuses = {
  saved: 'Saved',
  new: 'New match',
  blocked: 'On hold',
  qualify: 'Check fit',
  questions: 'Needs answers',
  ready: 'Ready to send',
  submitted: 'Submitted',
  uncertain: 'Confirm receipt',
  manual: 'Apply on their site',
  submitting: 'Sending',
  external: 'Applied by you',
  skipped: 'Skipped',
}
// What each status means and who acts next, in the words shown beside a job and in Help.
export const meaning = {
  new: 'Matches your search. Read the posting, then check its form to see what it asks.',
  qualify: 'Something in the posting needs your judgment before it can be sent.',
  questions: 'The form asks something FieldApply will not answer for you.',
  ready: 'You approved this. It goes out when auto-apply is on.',
  submitting: 'The application is being sent now.',
  submitted: 'The employer’s site showed a confirmation. Check your email for theirs.',
  uncertain:
    'The send button was clicked but no clear confirmation appeared. Check your email or the employer’s site. FieldApply will not retry.',
  manual: 'This form needs you. Open the posting, apply there, then mark it applied.',
  external: 'You marked this one as applied.',
  blocked: 'Your profile or search settings rule this out for now.',
  skipped: 'You passed on this one. Restore it any time.',
}
export const complete = ['submitted', 'external']
// A manual job is only urgent when automation handed it back. Boards that always need a
// manual application are ordinary matches, and there can be hundreds of them.
const handedBack = (j) => j.status === 'manual' && !j.manualOnly
export const groups = {
  attention: (j) => ['questions', 'uncertain'].includes(j.status) || handedBack(j),
  ready: (j) => ['ready', 'submitting'].includes(j.status),
  review: (j) => ['new', 'qualify'].includes(j.status) || (j.status === 'manual' && !handedBack(j)),
  complete: (j) => complete.includes(j.status),
  blocked: (j) => j.status === 'blocked',
  skipped: (j) => j.status === 'skipped',
}
export function inGroup(j, k) {
  if (k === 'all') return j.status !== 'skipped'
  if (k === 'saved') return j.saved
  return groups[k](j)
}
export const label = (j) =>
  demo() && j.status === 'submitted'
    ? 'Simulated'
    : j.status === 'questions' && j.questions
      ? j.questions + (j.questions === 1 ? ' question' : ' questions')
      : statuses[j.status]
export const pill = (j) =>
  `<span class="pill ${j.status} ${groups.attention(j) ? 'handoff' : ''}">${label(j)}</span>`
// Sending records two events: the attempt with its answers, then the result. People
// think of that as one thing, so show the result and keep the answers inside it.
export function merge(events) {
  const out = []
  for (let i = 0; i < events.length; i++) {
    const [event, before] = [events[i], events[i + 1]]
    if (!event.attempt && before?.attempt && before.id === event.id) {
      out.push({ ...event, fields: before.fields })
      i++
    } else out.push(event)
  }
  return out
}
