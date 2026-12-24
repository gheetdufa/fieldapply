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
const sponsorSteps = `AI checklists need a sponsor. To add one, stop FieldApply first, then start it with their address.

Mac or Linux:

    FIELDAPPLY_BROKER_URL=https://THEIR-ADDRESS node bin/fieldapply.mjs start

Windows PowerShell:

    $env:FIELDAPPLY_BROKER_URL="https://THEIR-ADDRESS"; node bin/fieldapply.mjs start
`
const readme = `# FieldApply

Search employers' own job boards, track your matches, and fill in applications from this computer.

## Start

1. Install Node 22 or later from https://nodejs.org.
2. On a Mac, double-click "Open FieldApply". Anywhere else, open a terminal in this folder and run:

       node bin/fieldapply.mjs start

3. Type a job title to search.

Keep the window that opens. Closing it stops FieldApply.

## If your Mac blocks "Open FieldApply"

If you trust who sent you this folder, choose Done. Then open System Settings > Privacy & Security,
scroll down and choose Open Anyway.

## To read and fill in forms

On a Mac, open the Terminal app, type cd and a space, drag this folder onto the window and press
Return. Then run these once:

    npm install --no-save playwright
    npx playwright install chromium

Reload the page. To try it on made-up jobs, choose Help, then "Try a practice run".

## Good to know

- Auto-apply is off every time you start. Once on, it can send new matches that ask nothing new
  without another review.
- Your profile and resume are stored unencrypted in the data folder. Don't share this folder after
  you have used it.

## Credits (optional)

${origin ? 'AI checklists are sponsored by ' + origin + '. Choose Credits in the app to sign in. The sponsor sees your account and the public postings you ask about, never your resume or answers.' : sponsorSteps}`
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
