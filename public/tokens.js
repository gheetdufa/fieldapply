import { list } from './catalog.js' // Served from lib/catalog.mjs.
import { employer, readBoard } from './employers.js'
import { esc } from './html.js'
import { icon } from './icons.js'

// Chips on top of a hidden textarea. The textarea stays the single source of truth,
// so saving, presets and the server format are the same as typing the list by hand.
export const split = list
const readers = {
  text: (value) => split(value),
  boards: (value) =>
    value
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(readBoard),
}
// A saved profile can still hold full board links.
const shortened = (value) => {
  try {
    return readBoard(value)
  } catch {
    return value
  }
}
const labels = {
  text: (value) => (value === '*' ? 'Any title' : value),
  boards: (value) => employer(shortened(value)).name,
}
const parts = (field) => {
  const box = field.closest('[data-tokens]')
  const kind = box.dataset.tokens
  return { box, read: readers[kind], label: labels[kind], glue: kind === 'boards' ? '\n' : ', ' }
}
export function showTokens(field) {
  const { box, label } = parts(field)
  box.querySelector('.chosen').innerHTML = split(field.value)
    .map(
      (value) =>
        `<li><span>${esc(label(value))}</span><button type="button" data-token="${esc(value)}" aria-label="Remove ${esc(label(value))}">${icon('x')}</button></li>`,
    )
    .join('')
}
function write(field, values) {
  field.value = values.join(parts(field).glue)
  showTokens(field)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
export function addToken(input) {
  const box = input.closest('[data-tokens]')
  const field = box.querySelector('textarea')
  const problem = box.querySelector('.problem')
  const typed = input.value.trim()
  problem.textContent = ''
  if (!typed) return true
  try {
    write(field, split([field.value, ...parts(field).read(typed)].join('\n')))
    input.value = ''
    return true
  } catch (error) {
    problem.textContent = error.message
    return false
  }
}
document.addEventListener('keydown', (e) => {
  const input = e.target.closest?.('[data-tokens] input')
  // Enter also picks a word in Chinese, Japanese and Korean keyboards.
  if (!input || e.isComposing) return
  if (e.key === 'Enter' || (/^[,，、،]$/.test(e.key) && input.value.trim())) {
    // Enter on an empty box submits the form as usual.
    if (e.key === 'Enter' && !input.value.trim()) return
    e.preventDefault()
    addToken(input)
  } else if (e.key === 'Backspace' && !input.value) {
    const field = input.closest('[data-tokens]').querySelector('textarea')
    if (field.value) write(field, split(field.value).slice(0, -1))
  }
})
document.addEventListener('focusout', (e) => {
  const input = e.target.closest?.('[data-tokens] input')
  if (input) addToken(input)
})
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-token]')
  if (!button) return
  const box = button.closest('[data-tokens]')
  const field = box.querySelector('textarea')
  write(
    field,
    split(field.value).filter((x) => x !== button.dataset.token),
  )
  box.querySelector('input').focus()
})
export function tokenField({
  name,
  title,
  value,
  kind = 'text',
  hint = '',
  placeholder = '',
  optional = false,
}) {
  return `<div class="field" data-tokens="${kind}" role="group" aria-labelledby="label-${name}">
    <span class="name" id="label-${name}">${title}${optional ? ' <span class="optional">Optional</span>' : ''}</span>${hint ? `<span class="hint">${hint}</span>` : ''}
    <textarea name="${name}" hidden>${esc(value)}</textarea>
    <div class="tokens"><ul class="chosen"></ul><input type="text" aria-label="Add to ${title.toLowerCase()}" placeholder="${esc(placeholder)}" autocomplete="off"></div>
    <span class="problem" role="alert"></span></div>`
}
