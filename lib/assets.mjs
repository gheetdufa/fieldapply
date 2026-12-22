// Every file the browser may load. The server only answers for these paths and the
// client package ships exactly these files, so a new screen is added in one place.
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  txt: 'text/plain',
}
export const files = [
  'index.html',
  'mark.svg',
  'stamp.svg',
  'prompt.js',
  'app.js',
  'store.js',
  'next.js',
  'employers.js',
  'jobs.js',
  'detail.js',
  'profile.js',
  'dialogs.js',
  'credits.js',
  'history.js',
  'shell.js',
  'time.js',
  'status.js',
  'html.js',
  'icons.js',
  'theme.css',
  'base.css',
  'controls.css',
  'shell.css',
  'jobs.css',
  'dialog.css',
  'style.css',
  'fonts/familjen.woff2',
  'fonts/schibsted.woff2',
  'fonts/LICENSE.txt',
]
export const resources = Object.fromEntries(
  files.map((name) => ['/' + (name === 'index.html' ? '' : name), [name, types[name.split('.').pop()]]]),
)
