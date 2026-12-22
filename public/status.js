import { demo } from './store.js'

export const statuses = {
  saved: 'Saved',
  new: 'Matched',
  blocked: 'On hold',
  qualify: 'Check fit',
  questions: 'Answer needed',
  ready: 'Ready',
  submitted: 'Submitted',
  uncertain: 'Verify receipt',
  manual: 'Finish manually',
  submitting: 'Sending',
  external: 'Applied by you',
  skipped: 'Skipped',
}
export const attention = ['questions', 'qualify', 'uncertain', 'manual'],
  complete = ['submitted', 'external']
export function inGroup(j, k) {
  if (k === 'all') return j.status !== 'skipped'
  if (k === 'saved') return j.saved
  if (k === 'attention') return attention.includes(j.status)
  if (k === 'complete') return complete.includes(j.status)
  return j.status === k
}
export const pill = (status) =>
  '<span class="pill ' +
  status +
  '">' +
  (demo() && status === 'submitted' ? 'Simulated' : statuses[status]) +
  '</span>'
