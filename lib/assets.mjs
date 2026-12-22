// Every file the browser may load. The server only answers for these paths and the
// client package ships exactly these files, so a new screen is added in one place.
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
}
export const files = ['index.html', 'mark.svg', 'stamp.svg', 'prompt.js', 'app.js', 'style.css']
export const resources = Object.fromEntries(
  files.map((name) => ['/' + (name === 'index.html' ? '' : name), [name, types[name.split('.').pop()]]]),
)
