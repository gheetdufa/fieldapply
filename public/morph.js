// Updates the page in place, keeping focus, typing and scroll.
const nameOf = (node) =>
  node.nodeType === 1
    ? node.id ||
      node.dataset.key ||
      (node.dataset.act ? node.dataset.act + ' ' + (node.dataset.id || '') : '')
    : ''
const alike = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && nameOf(a) === nameOf(b)
const theirs = (el, name) => (name === 'open' && el.nodeName === 'DETAILS') || name === 'aria-busy'

function attributes(from, to) {
  for (const { name, value } of to.attributes)
    if (!theirs(from, name) && from.getAttribute(name) !== value) from.setAttribute(name, value)
  for (const { name } of [...from.attributes])
    if (!theirs(from, name) && !to.hasAttribute(name)) from.removeAttribute(name)
}
function children(from, to) {
  let at = from.firstChild
  for (const next of [...to.childNodes]) {
    let match = at
    while (match && !alike(match, next)) match = match.nextSibling
    if (!match || (match !== at && !nameOf(next))) {
      from.insertBefore(next, at)
      continue
    }
    if (match === at) at = at.nextSibling
    else from.insertBefore(match, at)
    if (match.nodeType !== 1) {
      if (match.data !== next.data) match.data = next.data
    } else if (!match.isEqualNode(next)) {
      attributes(match, next)
      children(match, next)
    }
  }
  while (at) {
    const gone = at
    at = at.nextSibling
    gone.remove()
  }
}
export function morph(target, html) {
  const held = document.activeElement
  const inside = held && held !== target && target.contains(held)
  const next = target.cloneNode(false)
  next.innerHTML = html
  children(target, next)
  if (inside && held.isConnected && document.activeElement !== held) held.focus({ preventScroll: true })
  return !inside || held.isConnected
}
export function paint(target, screen, html) {
  if (target.dataset.screen === screen) return morph(target, html)
  target.innerHTML = html
  target.dataset.screen = screen
}
