import { btn, esc, tileFor } from './html.js'
import { plural } from './next.js'
import { footer, heading, page } from './shell.js'
import { complete, inGroup, label } from './status.js'
import { app, demo } from './store.js'
import { clock, dayLabel } from './time.js'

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
function entry(e) {
  const tone = complete.includes(e.status) ? e.status : ''
  return `<li><time>${clock(e.time)}</time>${tileFor(e.company)}<div><b>${esc(e.title)}</b><small>${esc(e.company)}</small>${
    e.note ? `<p>${esc(e.note)}</p>` : ''
  }${
    e.fields?.length
      ? `<details><summary>What was sent</summary><div class="sent"><dl>${e.fields
          .map((f) => `<dt>${esc(f.label)}</dt><dd>${esc([f.value].flat().join(', '))}</dd>`)
          .join('')}</dl></div></details>`
      : ''
  }</div><span class="pill ${tone}">${label(e)}</span></li>`
}
export function activity() {
  const days = new Map()
  for (const e of merge(app.state.history)) {
    const day = dayLabel(e.time)
    days.set(day, [...(days.get(day) || []), e])
  }
  const sent = app.state.jobs.filter((j) => inGroup(j, 'complete')).length
  page.innerHTML =
    heading(
      'History',
      '',
      sent ? `${plural(sent, 'application')} ${demo() ? 'simulated' : 'sent'} so far.` : '',
    ) +
    ([...days]
      .map(
        ([day, events]) =>
          `<section class="day"><h2>${day}</h2><ol>${events.map(entry).join('')}</ol></section>`,
      )
      .join('') ||
      `<div class="empty"><h3>Nothing here yet</h3><p>Each form check, approval and application is recorded here, with the answers that were sent.</p>${btn('inbox', 'Go to jobs')}</div>`) +
    footer()
}
