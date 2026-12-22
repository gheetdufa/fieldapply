import { tile } from './employers.js'
import { icon } from './icons.js'
export const $ = (s) => document.querySelector(s)
export const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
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
export const tileFor = (company) => {
  const { letter, tone } = tile(company)
  return `<span class="tile tone${tone}" aria-hidden="true">${esc(letter)}</span>`
}
