import { readFileSync } from 'node:fs'

// The hosted pages load nothing from other origins except the bot check. Everything
// else is inlined, so the content policy can stay closed to scripts, fonts and images.
const asset = (path) => readFileSync(new URL('../public/' + path, import.meta.url))
const uri = (path, type) => `data:${type};base64,${asset(path).toString('base64')}`
const summary =
  'Finds openings on employers’ own job boards, fills in your details and asks you only what it can’t know. Runs on your computer.'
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
.cf-turnstile{min-height:65px;margin:18px 0 12px}.cf-turnstile:empty::before{content:'Loading the human check. If it doesn’t appear, an ad blocker may be hiding it.';color:var(--dim);font-size:14px}.need{margin:18px 0 12px}@media(scripting:none){.cf-turnstile{display:none}}form+small{margin-top:14px}.todo{display:grid;gap:26px;margin-top:26px}.todo h2{font-size:22px}.todo p{margin-top:4px}details{margin-top:28px;padding-top:18px;border-top:1px solid var(--line)}summary{cursor:pointer;font-weight:600;color:var(--link)}.narrow .card{margin-top:24px}.narrow p>.button{margin-top:10px}.narrow h3{margin-top:28px}.narrow h3+p{margin-top:4px}.card{padding:26px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
button,.button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:11px 22px;font:600 16px/1.3 system-ui,-apple-system,sans-serif;color:#fff;text-decoration:none;background:var(--brand);border:0;border-radius:9px;cursor:pointer}
button:hover,.button:hover{background:var(--brand-hover)}
code{display:block;margin-top:10px;padding:14px 16px;font:14px/1.5 ui-monospace,Consolas,monospace;color:#eef1fb;background:#060a17;border-radius:9px;overflow-wrap:anywhere;user-select:all}`

const landingCss = `.sky{position:relative;padding:clamp(48px,7vw,84px) 0 max(230px,23vw);color:#fff;background:#2344d6 url(${uri('field.svg', 'image/svg+xml')}) 70% bottom/max(100%,1180px) auto no-repeat}
.sky h1{max-width:19ch;font-size:clamp(42px,7.4vw,78px);line-height:.96}.sky p{max-width:44ch;margin-top:20px;font-size:18px;color:#e6ecff}
.sky :focus-visible{outline-color:#fff}
.sky .button{margin-top:26px;color:#1c1500;background:var(--sun)}.sky .button:hover{background:#ffd95c}
section.wrap{padding-block:clamp(52px,7vw,84px) 0}
.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;margin-top:26px}
.trio h3{margin-top:18px}.trio p{margin-top:4px;font-size:15px}
.demo{display:grid;align-content:center;gap:7px;height:178px;padding:18px;background:#e9edf6;border-radius:16px;color:#111a33;font-size:14px;overflow:hidden}
.demo span{display:flex;justify-content:space-between;gap:12px;padding:8px 12px;background:#fff;border-radius:8px}.demo b{font-size:13px;color:#11694a}.demo .ask{background:var(--sun)}.demo .ask b{color:inherit}.demo img{max-width:100%;max-height:172px;margin:auto}
.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;margin-top:26px;counter-reset:s}
.steps li{counter-increment:s;padding-top:16px;border-top:3px solid var(--sun)}.steps li::before{content:counter(s);font:700 26px/1 Familjen,sans-serif;color:var(--link)}.steps .button{margin-top:12px}.steps h3{margin-top:8px}.steps p{margin-top:4px;font-size:15px}
.split{display:grid;grid-template-columns:1.1fr 1fr;gap:48px;align-items:start}
.never{display:grid;gap:14px;margin-top:22px}.never li{padding-left:18px;border-left:3px solid var(--line)}.never b{display:block}.never span{color:var(--dim);font-size:15px}
.end{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px 24px;margin-top:72px;padding-block:22px 34px;border-top:1px solid var(--line)}
@media(max-width:1000px){.sky p{max-width:35ch}.trio,.steps{gap:20px}.demo{padding:14px;font-size:13px}.demo span{padding:7px 10px;gap:8px}.demo b{font-size:12px}}
@media(max-width:760px){.trio,.steps,.split{grid-template-columns:minmax(0,1fr)}.sky{background-size:auto 340px;padding-bottom:262px}}`

export function landing(join, download = '') {
  return document(
    'FieldApply · Job applications without the retyping',
    `<style>${landingCss}</style>
    <div class="sky"><div class="wrap"><h1>Job applications without the retyping</h1><p>FieldApply finds openings on employers’ own job boards, fills in your details and asks you only what it can’t know. It runs on your computer.</p><a class="button" href="#start">See how to start</a></div></div>
    <section class="wrap"><h2>What it does</h2><div class="trio">
      <article><div class="demo" aria-hidden="true"><span>Care coordinator<b>New match</b></span><span>Staff nurse<b>New match</b></span><span>Clinic manager<b>New match</b></span></div><h3>Finds openings that fit</h3><p>Pick a job title, a place and the employers you care about. It checks their boards for you.</p></article>
      <article><div class="demo" aria-hidden="true"><span>Name<b>Filled in</b></span><span>Résumé<b>Filled in</b></span><span class="ask">Are you licensed here?<b>Asks you</b></span></div><h3>Fills in what it knows</h3><p>Your contact details and résumé go in the right boxes. Any other required question comes to you. Optional ones can stay blank.</p></article>
      <article><div class="demo" aria-hidden="true"><img src="${uri('stamp.svg', 'image/svg+xml')}" alt=""></div><h3>Sends when you say so</h3><p>Nothing goes out until you turn on auto-apply. You set the daily limit and can pause any time.</p></article>
    </div></section>
    <section class="wrap" id="start"><h2>How to start</h2><ol class="steps">
      <li><h3>Get the app</h3>${
        download
          ? `<p>Download the ZIP and unzip it. It needs Node 22 or later.</p><a class="button" href="${download}">Download FieldApply</a>`
          : '<p>Ask the person who invited you for <strong>FieldApply.zip</strong> and unzip it. It needs Node 22 or later.</p>'
      }</li>
      <li><h3>Open it</h3><p>On a Mac, double-click <strong>Open FieldApply</strong>. Anywhere else, run this in the folder.</p><code>node bin/fieldapply.mjs start</code></li>
      <li><h3>Search</h3><p>Type a job title and look around. You don’t need an account or a résumé until you’re ready to apply.</p></li>
    </ol></section>
    <section class="wrap split"><div><h2>What it won’t do</h2><ul class="never">
      <li><b>Guess about you</b><span>Licenses, work authorization, experience and anything you’d sign are always your answer.</span></li>
      <li><b>Get past a human check</b><span>If a site asks for one, FieldApply stops and hands the form to you.</span></li>
      <li><b>Resend when it’s unsure</b><span>If it can’t tell whether an application went through, it stops and asks you to check.</span></li>
      <li><b>Upload your profile here</b><span>Your résumé, answers and history stay on your computer. This site never receives them.</span></li>
    </ul></div>${join}</section>
    <footer class="wrap end"><small>FieldApply runs on your computer. This site only handles optional credits.</small><small><a href="/signup">Sign in for credits</a></small></footer>`,
    { widget: true, heading: false },
  )
}
export function document(title, main, { widget = false, heading = true } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading ? title + ' · FieldApply' : title}</title>${
    heading
      ? '<meta name="robots" content="noindex">'
      : `<meta name="description" content="${summary}"><meta property="og:title" content="${title}"><meta property="og:description" content="${summary}"><meta property="og:type" content="website">`
  }<link rel="icon" href="${mark}"><style>${css}</style>${
    widget ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''
  }</head><body><header class="top"><a class="brand" href="/"><img src="${mark}" alt="">FieldApply</a></header>${
    heading
      ? `<main class="wrap"><div class="narrow"><h1>${title}</h1>${main}</div></main>`
      : `<main>${main}</main>`
  }</body></html>`
}
// One form for the home page and /signup. It must post from this exact origin.
export const joinForm = (site) =>
  `<form action="/signup" method="post"><div class="cf-turnstile" data-sitekey="${site}" data-action="fieldapply_signup" data-size="flexible"></div><noscript><p class="need">Signing in needs JavaScript for the human check. Turn it on and reload this page. You can use FieldApply without signing in.</p></noscript><button>Continue with Google</button></form>`
