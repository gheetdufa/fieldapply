const paths = {
  terminal: 'M3 4h18v16H3z M7 9l3 3-3 3 M13 15h4',
  save: 'M6 4h12v17l-6-4-6 4z',
  copy: 'M8 8h12v13H8z M16 5V3H4v13h1',
  inbox: 'M3 14l3-9h12l3 9v5H3z M3 14h5l2 3h4l2-3h5',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l4 2',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  play: 'M6 4v16l13-8z',
  plus: 'M12 4v16M4 12h16',
  x: 'm6 6 12 12M6 18 18 6',
  check: 'm4 13 5 5L20 6',
  refresh: 'M21 11a9 9 0 1 0-2 7 M21 5v6h-6',
  pause: 'M8 5v14M16 5v14',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  ticket: 'M3 7h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z M14 7v2M14 13v2M14 18v1',
  out: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v5 M12 7.500v.1',
  link: 'M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1 M14 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l1-1',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700 M12 16.500v.1',
  file: 'M6 3h8l5 5v13H6z M14 3v5h5 M9 13h7 M9 17h5',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
}
export const icon = (k) =>
  k
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[k] +
      '"/></svg>'
    : ''
