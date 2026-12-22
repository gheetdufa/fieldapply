import { esc } from './html.js'
import { footer, heading, page } from './shell.js'
import { pill } from './status.js'
import { app } from './store.js'
import { stamp } from './time.js'

export function activity() {
  page.innerHTML =
    heading('History') +
    '<div class="panel">' +
    (app.state.history
      .map(
        (e) =>
          '<div class="item"><div class="body"><b>' +
          esc(e.title) +
          '</b><small>' +
          esc(e.company) +
          ' · ' +
          stamp(e.time) +
          '</small>' +
          (e.note ? '<p class="small">' + esc(e.note) + '</p>' : '') +
          (e.fields
            ? '<details><summary>Answers at submission</summary>' +
              e.fields.map((f) => '<p>' + esc(f.label) + ' — ' + esc(f.value) + '</p>').join('') +
              '</details>'
            : '') +
          '</div>' +
          (e.attempt ? '<span class="pill">Attempt</span>' : pill(e)) +
          '</div>',
      )
      .join('') || '<div class="empty">Checks and application receipts will appear here.</div>') +
    '</div>' +
    footer()
}
