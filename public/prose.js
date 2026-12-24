import { esc, readable } from './html.js'

const usual = new RegExp(
  '^(?:' +
    '(?:about|why|who|how|what|when|where|our|your|more about) .+|' +
    '(?:the|this) (?:role|team|job|position|work|company|opportunity|impact|person|ideal)\\b.*|' +
    'a (?:typical )?day\\b.*|equal (?:employment )?opportunity\\b.*|(?:(?:nice[- ]to|must)[- ]have|bonus)s?\\b.*|' +
    "(?:[\\w’'&+/-]+ ){0,3}(?:responsibilities|requirements|qualifications|duties|perks|compensation|" +
    'overview|summary|description|expectations|range|statement|disclosure|notice|schedule|location|salary|' +
    'education)|' +
    '(?:skills|experience|benefits|pay|hours|shift|culture|values|diversity|equity|inclusion|disclaimer)|' +
    '(?:benefits|compensation|responsibilities|requirements|qualifications|skills|experience) (?:and|&|\\().+' +
    ')$',
  'i',
)
const joining = /^(?:an?|and|the|of|for|to|in|at|on|or|with|our|your|you|we|by|from|is|&|\+|-|–|—|\/)$/i
const titled = (line) => {
  const words = line.split(' ')
  return words.length > 1 && words.every((word) => joining.test(word) || /^\p{Lu}/u.test(word))
}
function headed(lines) {
  let before = false
  return lines.map((line, i) => {
    const short = line.length < 64
    const open = /(?::|…|\.\.\.)$/.test(line)
    const heading =
      short &&
      (open ||
        (!/[.,;!]$|: |^#/.test(line) &&
          (usual.test(line) ||
            (/\p{Lu}{4}/u.test(line) && !/[\p{Ll}\p{Lo}]/u.test(line)) ||
            (!before && titled(line) && !/[)\d]$/.test(line) && lines[i + 1]?.length >= 64))))
    before = heading
    return heading
  })
}
export function prose(text) {
  const lines = readable(text || 'This posting has no description here. Open the original to read it.')
    .split(/\s*•[\s•]*/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
  const headings = headed(lines)
  return lines.map((line, i) => (headings[i] ? `<h4>${esc(line)}</h4>` : `<p>${esc(line)}</p>`)).join('')
}
