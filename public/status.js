import { demo, limitReached, live } from './store.js'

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
  closed: 'Closed',
  skipped: 'Skipped',
}
// History also records things that aren't a status a job can stay in.
const events = { restored: 'Put back', unsent: 'Never arrived' }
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
  closed: 'The employer took this posting down, or its link has changed.',
  skipped: 'You passed on this one. Restore it any time.',
}
// The same, for one job as things are right now.
export function explain(j) {
  if (demo())
    return (
      {
        new: 'A made-up job. Check its form to see what it asks, or run the simulation.',
        ready: 'You approved this. It goes through when you run the simulation again.',
        submitted: 'The made-up employer’s page showed a confirmation. Nothing real was sent.',
        manual:
          'This form checks that you’re a person, so FieldApply stops. With a real job you would finish it on the employer’s site. In practice there is nothing more to do here.',
      }[j.status] || meaning[j.status]
    )
  if (j.status === 'manual' && j.manualOnly)
    return 'You apply for this one on the employer’s site. Open the posting, apply there, then mark it applied.'
  if (j.status === 'new' && j.checked)
    return 'The form asks nothing new. Read the posting, then approve it to line it up.'
  if (j.status === 'ready' && live())
    return limitReached()
      ? 'You approved this. Today’s limit is used up, so it goes out tomorrow.'
      : 'You approved this. It goes out on the next run.'
  return meaning[j.status]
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
  closed: (j) => j.status === 'closed',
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
      : j.status === 'new' && j.checked
        ? 'Ready to approve'
        : statuses[j.status] || events[j.status]
export const pill = (j) =>
  `<span class="pill ${j.status} ${groups.attention(j) ? 'handoff' : ''}">${label(j)}</span>`
// Sending records two events: the attempt with its answers, then the result. People
// think of that as one thing, so show the result with the answers inside it, at the time
// it was sent. Anything the person says about it later stays an entry of its own.
export function merge(events) {
  const out = []
  for (let i = 0; i < events.length; i++) {
    const [event, before] = [events[i], events[i + 1]]
    const result = ['submitted', 'uncertain'].includes(event.status) && !event.attempt
    if (result && before?.attempt && before.id === event.id) {
      out.push({ ...event, time: before.time, fields: before.fields })
      i++
    } else out.push(event)
  }
  return out
}
