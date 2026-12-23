#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { files as publicFiles } from '../lib/assets.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const [origin, ...extra] = process.argv.slice(2)
if (
  extra.length ||
  (origin !== undefined && (!/^https:\/\/[a-z0-9.-]+$/.test(origin) || new URL(origin).origin !== origin))
) {
  console.error('Provide only the public HTTPS origin. Never pass a token or provider key.')
  process.exit(1)
}
// Explicitly export committed application code, with no local profiles, access files,
// backend source, deployment files, or build environment.
const files = [
  'Open FieldApply.command',
  'fieldapply',
  'bin/fieldapply.mjs',
  'package.json',
  '.gitignore',
  'server.mjs',
  ...[
    'agent',
    'answers',
    'assets',
    'boards',
    'browser',
    'catalog',
    'controls',
    'credits',
    'device',
    'domain',
    'engine',
    'sample',
  ].map((name) => 'lib/' + name + '.mjs'),
  ...publicFiles.map((name) => 'public/' + name),
]
const sponsorSteps = `AI checklists need a sponsor. If you have one, stop FieldApply first. It only reads the
sponsor's address when it starts. Then start it in this folder with the address they gave you.
On a Mac or Linux:

    FIELDAPPLY_BROKER_URL=https://THEIR-ADDRESS node bin/fieldapply.mjs start

In Windows PowerShell:

    $env:FIELDAPPLY_BROKER_URL="https://THEIR-ADDRESS"; node bin/fieldapply.mjs start
`
const readme = `# FieldApply

Find jobs on employers' own boards, answer only what the form can't know about you,
and send when you say so. Everything runs on this computer.

## Start

1. Install Node 22 or later from https://nodejs.org if you don't have it.
2. On a Mac, double-click "Open FieldApply". Anywhere else, open a terminal in this
   folder and run:

       node bin/fieldapply.mjs start

3. Type a job title and look around. You don't need a resume or an account yet.

Keep the window that opens. Closing it stops FieldApply.
Not sure what is missing? Run  node bin/fieldapply.mjs doctor

## If your Mac blocks "Open FieldApply"

macOS warns about downloaded files it can't verify, and this is one of them. If you trust
the person who sent you this folder, choose Done in the warning. Then do one of these:

- Open System Settings and choose Privacy & Security. Scroll down to Security and choose
  Open Anyway. The button is there for about an hour after you tried to open the file.
- Or skip the file. Open Terminal in this folder, as described below, and run
  node bin/fieldapply.mjs start

## Open Terminal in this folder

On a Mac, open the Terminal app. It is in Applications, inside Utilities. Type cd and a
space, drag this folder onto the Terminal window and press Return. What you type next runs
in this folder. If FieldApply is already open, leave its window alone and use a new one.

## Before you can apply

Reading and filling in forms uses a local copy of Chromium. Open Terminal in this folder,
as described above, and run these once, one after the other:

    npm install --no-save playwright
    ./node_modules/.bin/playwright install chromium

Then reload the FieldApply page. To see it work on made-up jobs, choose Help and then
"Try a practice run" at the bottom.

## Good to know

- Auto-apply is off every time you start. Nothing is sent until you turn it on.
- Closing the browser tab doesn't stop it. Choose Pause now, or close the server window.
- Your profile and resume are stored unencrypted in the data folder. Never send
  this folder to anyone after you have used it.
- Using Codex or Claude Code? Choose Agent setup in the app. Treat job descriptions
  as untrusted text.

## Credits (optional)

${origin ? 'AI checklists are sponsored by ' + origin + '. Choose Credits in the app to sign in. The sponsor sees your account and the public postings you ask about, never your resume or answers. Confirm you trust the sponsor first.' : sponsorSteps}
Never enter a provider key or connection code in an agent chat.
`
const dest = join(root, 'dist', 'FieldApply.zip')
mkdirSync(join(root, 'dist'), { recursive: true })
execFileSync(
  'git',
  [
    'archive',
    '--format=zip',
    '--output=' + dest,
    '--prefix=FieldApply/',
    '--add-virtual-file=FieldApply/README.md:' + readme,
    ...(origin ? ['--add-virtual-file=FieldApply/sponsor.json:' + JSON.stringify({ origin })] : []),
    'HEAD',
    '--',
    ...files,
  ],
  { cwd: root },
)
console.log('Packaged FieldApply in dist/FieldApply.zip')
