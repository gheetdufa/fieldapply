import { readFileSync } from 'node:fs'

// The hosted pages load nothing from other origins except the bot check. Everything
// else is inlined, so the content policy can stay closed to scripts, fonts and images.
const asset = (path) => readFileSync(new URL('../public/' + path, import.meta.url))
const uri = (path, type) => `data:${type};base64,${asset(path).toString('base64')}`
const mark = uri('mark.svg', 'image/svg+xml')

const css = `@font-face{font-family:Familjen;src:url(${uri('fonts/familjen.woff2', 'font/woff2')}) format('woff2');font-weight:400 700}
:root{color-scheme:light dark;--bg:#f1f4fa;--surface:#fff;--sunken:#e9edf6;--ink:#111a33;--dim:#556079;--line:#dae0ec;--brand:#2344d6;--brand-hover:#1a35ad;--link:#2040c9;--sun:#ffc91f;--ok:#11694a}
@media(prefers-color-scheme:dark){:root{--bg:#0c1122;--surface:#151c32;--sunken:#222b46;--ink:#edf0fa;--dim:#a3aec9;--line:#28324f;--brand:#3d5cf0;--brand-hover:#5270ff;--link:#9db1ff;--ok:#6fd6a6}}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);background:var(--bg);font:16px/1.55 system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased}
h1,h2,h3,p,ol,ul{margin:0}ol,ul{padding:0;list-style:none}
h1,h2{font:700 clamp(32px,5vw,42px)/1.04 Familjen,sans-serif;letter-spacing:-.035em;text-wrap:balance}h2{font-size:clamp(26px,4vw,32px)}h3{font-size:17px;letter-spacing:-.01em}
p{color:var(--dim);margin-top:10px}a{color:var(--link);text-underline-offset:.2em}
small{display:block;color:var(--dim);font-size:13px;line-height:1.5}
:focus-visible{outline:3px solid var(--link);outline-offset:3px}
.top,.wrap{width:min(1080px,100% - 40px);margin-inline:auto}
.top{display:flex;align-items:center;justify-content:space-between;height:68px}
.brand{display:flex;align-items:center;gap:10px;font:700 24px/1 Familjen,sans-serif;letter-spacing:-.04em;color:var(--ink);text-decoration:none}.brand img{width:32px;height:32px}
.narrow{max-width:520px;margin:5vh auto 8vh}
.card{padding:26px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
button,.button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:11px 22px;font:600 16px/1.3 system-ui,-apple-system,sans-serif;color:#fff;text-decoration:none;background:var(--brand);border:0;border-radius:9px;cursor:pointer}
button:hover,.button:hover{background:var(--brand-hover)}
code{display:block;margin-top:10px;padding:14px 16px;font:14px/1.5 ui-monospace,Consolas,monospace;color:#eef1fb;background:#060a17;border-radius:9px;overflow-wrap:anywhere;user-select:all}`

export function document(title, main, { widget = false, heading = true } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading ? title + ' · FieldApply' : title}</title><link rel="icon" href="${mark}"><style>${css}</style>${
    widget ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''
  }</head><body><header class="top"><a class="brand" href="/"><img src="${mark}" alt="">FieldApply</a></header>${
    heading
      ? `<main class="wrap"><div class="narrow"><h1>${title}</h1>${main}</div></main>`
      : `<main>${main}</main>`
  }</body></html>`
}
