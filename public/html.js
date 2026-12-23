import { tile } from './employers.js'
import { icon } from './icons.js'
export const $ = (s) => document.querySelector(s)
// Invisible characters that flip the reading direction could make one employer's text
// rearrange the words around it.
const flips = /[\u202a-\u202e\u2066-\u2069]/g
export const esc = (x) => exact(String(x ?? '').replace(flips, ''))
// For values that have to come back exactly as they were, like the answer behind a button.
export const exact = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
// Some boards encode their text twice. Undo the leftover for display only, because
// a job's stored wording is part of the version an approval belongs to.
const named = {
  ...{ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ' },
  ...{ mdash: '—', ndash: '–', hellip: '…', bull: '•', middot: '·', shy: '', times: '×', deg: '°' },
  ...{ lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»' },
  ...{ euro: '€', pound: '£', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™', sect: '§' },
  ...{ szlig: 'ß', aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', oslash: 'ø', Oslash: 'Ø' },
  ...{ frac12: '½', iexcl: '¡', iquest: '¿' },
}
// Accented letters are named after the letter and its mark, like uuml and Eacute.
const marks = { grave: 0x300, acute: 0x301, circ: 0x302, tilde: 0x303, uml: 0x308, ring: 0x30a, cedil: 0x327 }
function letter(name) {
  const [, base, mark] = name.match(/^([A-Za-z])([a-z]+)$/) ?? []
  if (!Object.hasOwn(marks, mark ?? '')) return ''
  const made = (base + String.fromCodePoint(marks[mark])).normalize()
  return made.length === 1 ? made : ''
}
export const readable = (x) =>
  String(x ?? '').replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]\w{1,9}));/gi, (raw, number, hex, name) => {
    if (name) return Object.hasOwn(named, name) ? named[name] : letter(name) || raw
    const code = number ? Number(number) : parseInt(hex, 16)
    return code < 0x110000 ? String.fromCodePoint(code) : raw
  })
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
