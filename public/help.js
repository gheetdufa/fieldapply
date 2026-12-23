import { btn } from './html.js'
import { dialog } from './shell.js'
import { meaning, statuses } from './status.js'

const answers = [
  [
    'What does FieldApply do by itself?',
    'It reads public job boards, matches titles and locations, and fills in your name, contact details and résumé. With auto-apply on it also sends what you approved, plus clear matches whose forms ask nothing new, up to your daily limit.',
  ],
  [
    'When is something actually sent?',
    'Only while auto-apply is on for that profile. Approving a job lines it up, and if auto-apply is already on it is sent right away. The button always says which one it will do.',
  ],
  [
    'What will it never do?',
    'It never guesses about licenses, work authorization, experience or anything you would sign. It never solves a CAPTCHA and never resends an application it is unsure about.',
  ],
  [
    'Where is my information kept?',
    'In a file on this computer, readable by your user account. An employer receives it only when an application is filled in on their site.',
  ],
  [
    'Can I close this tab?',
    'Yes. FieldApply keeps working until you choose Pause or quit it in the window it started in. Auto-apply is always off when it starts again.',
  ],
  [
    'What happens to optional questions?',
    'They are left blank and listed for you before you approve. To answer one, apply on the employer’s site instead.',
  ],
  [
    'Why do some jobs send me to the employer’s site?',
    'Some portals need an account, several pages, extra files or a check that you’re a person. FieldApply tracks those jobs and leaves the form to you. Mark one as applied and it’s kept in your history.',
  ],
]
const keys = [
  ['/', 'Search your jobs'],
  ['J or →', 'Next job in the panel'],
  ['K or ←', 'Previous job'],
  ['S', 'Save or unsave the open job'],
  ['Esc', 'Close the panel'],
  ['?', 'Open this help'],
]
export function help() {
  const order = [
    'new',
    'qualify',
    'questions',
    'ready',
    'submitted',
    'uncertain',
    'manual',
    'blocked',
    'closed',
  ]
  dialog(
    'How FieldApply works',
    `<ol class="flow"><li><b>Find</b>Search employers’ job boards by title and place.</li><li><b>Check</b>Open a job, check its form and answer what it asks.</li><li><b>Approve</b>Line it up. Nothing is sent yet.</li><li><b>Send</b>Turn on auto-apply. Pause whenever you like.</li></ol>
    <div>${answers.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
    <h3>What each label means</h3><dl class="terms">${order
      .map((k) => `<dt><span class="pill ${k}">${statuses[k]}</span></dt><dd>${meaning[k]}</dd>`)
      .join('')}</dl>
    <h3>Keyboard</h3><dl class="terms keys">${keys
      .map(
        ([k, text]) =>
          `<dt>${k
            .split(' or ')
            .map((x) => `<kbd>${x}</kbd>`)
            .join(' ')}</dt><dd>${text}</dd>`,
      )
      .join('')}</dl>
    <div class="actions">${btn('demo', 'Try a practice run', 'play')}</div>`,
  )
}
