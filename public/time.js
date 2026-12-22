export const stamp = (s) =>
  new Date(s).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
