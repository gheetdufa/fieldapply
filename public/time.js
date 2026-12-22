const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 864e5)
const parse = (value) => {
  const d = new Date(value || NaN)
  return Number.isNaN(d.getTime()) ? null : d
}
export function clock(value) {
  return parse(value)?.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) || ''
}
// "Today", "Yesterday", "Friday", then a real date. A bare weekday is ambiguous after a week.
export function dayLabel(value, now = new Date()) {
  const d = parse(value)
  if (!d) return ''
  const days = daysBetween(d, now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'long' })
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}
export function ago(value, now = new Date()) {
  const d = parse(value)
  if (!d) return ''
  const minutes = Math.floor((now - d) / 6e4)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return minutes + ' min ago'
  if (minutes < 60 * 12) return Math.floor(minutes / 60) + ' hr ago'
  const days = daysBetween(d, now)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return days + ' days ago'
  if (days < 60) return Math.floor(days / 7) + ' weeks ago'
  return 'over ' + Math.floor(days / 30) + ' months ago'
}
export const stamp = (value) => [dayLabel(value), clock(value)].filter(Boolean).join(', ')
