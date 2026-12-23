import { list, places } from './catalog.js' // Served from lib/catalog.mjs.
import { employer, readBoard } from './employers.js'
import { esc } from './html.js'
import { icon } from './icons.js'

// Chips on top of a hidden textarea. The textarea stays the single source of truth,
// so saving, presets and the server format are the same as typing the list by hand.
export const split = list
// Locations are split with care, because "Austin, TX" is one place.
const saved = { text: split, boards: split, places }
// What was typed, as values to add. Links that can't be read stay in the box, with the reason.
const readers = {
  text: (value) => ({ values: split(value) }),
  places: (value) => ({ values: places(value) }),
  boards(value) {
    const values = [],
      left = []
    let problem = ''
    for (const link of value.split(/[\s,;]+/).filter(Boolean))
      try {
        values.push(readBoard(link))
      } catch (error) {
        left.push(link)
        problem ||= error.message
      }
    return { values, left: left.join(' '), problem }
  },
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
  places: (value) => value,
  boards: (value) => employer(shortened(value)).name,
}
const glue = { text: ', ', places: '; ', boards: '\n' }
const parts = (field) => {
  const box = field.closest('[data-tokens]')
  const kind = box.dataset.tokens
  return { box, chosen: saved[kind](field.value), read: readers[kind], label: labels[kind], glue: glue[kind] }
}
export function showTokens(field) {
  const { box, chosen, label } = parts(field)
  box.querySelector('.chosen').innerHTML = chosen
    .map(
      (value) =>
        `<li><span>${esc(label(value))}</span><button type="button" data-token="${esc(value)}" aria-label="Remove ${esc(label(value))}">${icon('x')}</button></li>`,
    )
    .join('')
}
function write(field, values) {
  field.value = [...new Set(values)].join(parts(field).glue)
  showTokens(field)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
export function addToken(input) {
  const box = input.closest('[data-tokens]')
  const field = box.querySelector('textarea')
  const { chosen, read } = parts(field)
  const { values, left = '', problem = '' } = read(input.value.trim())
  box.querySelector('.problem').textContent = problem
  // Empty the box first, so whoever listens for the change sees only what is left in it.
  input.value = left
  if (values.length) write(field, [...chosen, ...values])
  return !left
}
document.addEventListener('keydown', (e) => {
  const input = e.target.closest?.('[data-tokens] input')
  // Enter also picks a word in Chinese, Japanese and Korean keyboards.
  if (!input || e.isComposing) return
  // A comma can also be the middle of a place, so locations wait for Enter.
  const comma = /^[,，、،]$/.test(e.key) && !input.closest('[data-tokens=places]')
  if (e.key === 'Enter' || (comma && input.value.trim())) {
    // Enter on an empty box submits the form as usual.
    if (e.key === 'Enter' && !input.value.trim()) return
    e.preventDefault()
    addToken(input)
  } else if (e.key === 'Backspace' && !input.value && !e.repeat) {
    // Holding the key stops at the typed text. Each chip takes a press of its own.
    const field = input.closest('[data-tokens]').querySelector('textarea')
    if (field.value) write(field, parts(field).chosen.slice(0, -1))
  }
})
// The box would join pasted lines with spaces, turning a list into one long phrase.
document.addEventListener('paste', (e) => {
  const input = e.target.closest?.('[data-tokens] input')
  const text = e.clipboardData?.getData('text').trim() ?? ''
  if (!input || !/[\r\n]/.test(text)) return
  e.preventDefault()
  input.setRangeText(text.replace(/\s*[\r\n]\s*/g, '; '), input.selectionStart, input.selectionEnd, 'end')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  addToken(input)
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
    parts(field).chosen.filter((x) => x !== button.dataset.token),
  )
  box.querySelector('input').focus()
})
export function tokenField({
  name,
  title,
  value,
  kind = name === 'locations' ? 'places' : 'text',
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
