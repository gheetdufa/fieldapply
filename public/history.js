import { btn, esc, tileFor } from './html.js'
import { plural } from './next.js'
import { footer, heading, page } from './shell.js'
import { paint } from './morph.js'
import { complete, inGroup, label, merge } from './status.js'
import { app, demo } from './store.js'
import { clock, dayLabel } from './time.js'

function entry(e) {
  // A send that was cut off before results were recorded. It isn't being sent any more.
  const cut =
    e.status === 'submitting' && !app.state.jobs.some((j) => j.id === e.id && j.status === 'submitting')
  if (cut) e = { ...e, status: 'uncertain' }
  const tone = complete.includes(e.status) ? e.status : ''
  return `<li data-key="${esc(e.id + e.time)}"><time>${clock(e.time)}</time>${tileFor(e.company)}<div><b>${esc(e.title)}</b><small>${esc(e.company)}</small>${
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
  paint(
    page,
    'history ' + app.id,
    heading(
      'History',
      '',
      sent ? `${plural(sent, 'application')} ${demo() ? 'simulated' : 'sent'} so far.` : '',
    ) +
      ([...days]
        .map(
          ([day, events]) =>
            `<section class="day" data-key="${day}"><h2>${day}</h2><ol>${events.map(entry).join('')}</ol></section>`,
        )
        .join('') ||
        `<div class="empty"><h3>Nothing here yet</h3><p>Each form check, approval and application is recorded here, with the answers that were sent.</p>${btn('inbox', 'Go to jobs')}</div>`) +
      footer(),
  )
}
