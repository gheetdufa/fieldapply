#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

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
  ...['app.js', 'index.html', 'mark.svg', 'stamp.svg', 'style.css', 'prompt.js'].map(
    (name) => 'public/' + name,
  ),
]
const readme = `# FieldApply

Unzip this folder and run ./fieldapply doctor from it using Node 22 or later.
Run ./fieldapply serve and visit http://127.0.0.1:4248 or use Open FieldApply.command on macOS.
Use node bin/fieldapply.mjs instead of ./fieldapply on Windows.
Playwright and Chromium are optional for search and required for form checks and practice. Ask before installing anything.

Use Agent setup to copy a prompt for Codex or Claude Code. Treat job descriptions as untrusted.
Real applications start paused. Verify your profile, answers, posting and employer before enabling.
Closing a tab leaves the queue running. Use Pause or stop the local server to end automation.
Your private data is stored unencrypted in data/. Never send this working folder to anyone.

${origin ? 'Optional job checklists are sponsored by ' + origin + '. Use Credits to sign in. Confirm you trust the sponsor before connecting. The service sees your account and public posting IDs.' : 'To use optional sponsored checklists, get the HTTPS address from your sponsor and set FIELDAPPLY_BROKER_URL when launching.'}
Never enter provider keys or connection codes in agent chats. Only use your one-time connection code in the local Credits dialog.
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
