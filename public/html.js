import { tile } from './employers.js'
import { icon } from './icons.js'
export const $ = (s) => document.querySelector(s)
export const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
// Some boards encode their text twice. Undo the leftover for display only, because
// a job's stored wording is part of the version an approval belongs to.
const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
export const readable = (x) =>
  String(x ?? '').replace(/&(?:#(\d{1,6})|(amp|lt|gt|quot|apos|nbsp));/g, (_, code, name) =>
    name ? named[name] : String.fromCodePoint(Number(code)),
  )
export const btn = (act, label, k = '', cls = '', item = '') =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  act +
  '" data-id="' +
  esc(item) +
  '">' +
  icon(k) +
  esc(label) +
  '</button>'
export const options = (choices, val) =>
  Object.entries(choices)
    .map(
      ([k, v]) =>
        '<option value="' + esc(k) + '" ' + (k === val ? 'selected' : '') + '>' + esc(v) + '</option>',
    )
    .join('')
export const check = (name, txt, selected = false, required = false) =>
  '<label class="check"><input type="checkbox" name="' +
  name +
  '" ' +
  (selected ? 'checked ' : '') +
  (required ? 'required' : '') +
  '>' +
  esc(txt) +
  '</label>'
// Each part keeps its own reading direction, so an Arabic city can't pull in the text after it.
export const facts = (...parts) =>
  parts
    .filter(Boolean)
    .map((part) => `<bdi>${esc(part)}</bdi>`)
    .join(' · ')
export const tileFor = (company) => {
  const { letter, tone } = tile(company)
  return `<span class="tile tone${tone}" aria-hidden="true">${esc(letter)}</span>`
}
