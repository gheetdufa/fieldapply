import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { current, checkDestination } from './boards.mjs'
import { plan } from './answers.mjs'
import { intercept, sandbox } from './sample.mjs'
import { readControls } from './controls.mjs'

const require = createRequire(import.meta.url)
let instance
function playwright() {
  for (const req of [require, createRequire(new URL('../../auto_apply/package.json', import.meta.url))]) {
    try {
      return req('playwright')
    } catch {}
  }
}
export function availability() {
  const pw = playwright()
  return { playwright: !!pw, chromium: !!pw && existsSync(pw.chromium.executablePath()) }
}
export async function browser() {
  if (!instance?.isConnected()) {
    const pw = playwright()
    if (!pw || !existsSync(pw.chromium.executablePath()))
      throw Object.assign(
        Error(
          'FieldApply can’t read forms yet, because its Chromium browser isn’t installed. Run ./fieldapply doctor for the steps.',
        ),
        { code: 'setup' },
      )
    // The server handles these signals itself. Playwright's own handler would keep the
    // process alive after its window is closed.
    instance = await pw.chromium.launch({
      headless: true,
      handleSIGHUP: false,
    })
  }
  return instance
}
export async function closeBrowser() {
  await instance?.close()
}
// Employers get a neutral file name, whatever the file is called on this computer.
export const resumeName = 'Resume.pdf'
const challenge =
  /verify (you are|you.re) human|i.m not a robot|complete the captcha|enter (the |your )?(security|verification) code|check your email for a code/i
const widgets = 'iframe[title*="challenge" i]:visible, iframe[title^="reCAPTCHA"]:visible'
async function gate(page) {
  return (await page.getByText(challenge).first().isVisible()) || (await page.locator(widgets).count()) > 0
}
// Google's corner badge watches in the background and asks nothing. It doesn't stop
// anyone from reading the questions, but FieldApply never sends through it.
async function watched(page) {
  if (await page.getByText(challenge).first().isVisible()) return false
  const all = await page.locator(widgets).count()
  return (
    all > 0 && all === (await page.locator('.grecaptcha-badge iframe[title^="reCAPTCHA"]:visible').count())
  )
}
const locate = (form, ref) => form.locator('[data-fieldapply="' + ref + '"]')
async function applyValue(form, f, a) {
  const el = locate(form, f.ref)
  const value = f.value
  if (f.type === 'file') {
    await el.setInputFiles({
      name: resumeName,
      mimeType: 'application/pdf',
      buffer: Buffer.from(a.resume.data, 'base64'),
    })
    return
  }
  if (f.type === 'select') {
    const labels = [value].flat()
    await el.selectOption(labels.map((label) => ({ label })))
  } else if (f.type === 'combo') {
    for (const option of [value].flat()) {
      await el.click()
      if (!f.options.length) await el.fill(option)
      await form.page().getByRole('option', { name: option, exact: true }).click()
    }
  } else if (f.refs) {
    for (const [i, ref] of f.refs.entries()) {
      const wanted = [value].flat().includes(f.options[i])
      if (f.type === 'radio' && !wanted) continue
      await locate(form, ref).setChecked(wanted)
    }
  } else await el.fill(value)
}
async function verify(form, f, a) {
  const el = locate(form, f.ref)
  const values = [f.value].flat()
  if (f.type === 'file')
    return el.evaluate(
      (x, size) => x.files?.length === 1 && x.files[0].size === size,
      Buffer.from(a.resume.data, 'base64').length,
    )
  if (f.type === 'select') {
    const picked = await el.evaluate((x) => Array.from(x.selectedOptions).map((o) => o.label.trim()))
    return picked.length === values.length && values.every((x) => picked.includes(x))
  }
  if (f.refs) {
    for (const [i, ref] of f.refs.entries())
      if ((await locate(form, ref).isChecked()) !== values.includes(f.options[i])) return false
    return true
  }
  if (f.type === 'combo') {
    const picked = await el.evaluate((x) =>
      [
        ...(x
          .closest('.select-shell,[class*="-container"]')
          ?.querySelectorAll(
            '.select__single-value,.select__multi-value__label,[class*="-singleValue"],[class*="-multiValue"] > div:first-child',
          ) ?? []),
      ].map((v) => v.textContent.trim()),
    )
    if (picked.length) return values.length === picked.length && values.every((v) => picked.includes(v))
  }
  const actual = await el.inputValue()
  return actual === f.value || (f.type === 'tel' && actual.replace(/\D/g, '') === f.value.replace(/\D/g, ''))
}
export async function processForm(
  a,
  j,
  { send = false, begin, onPost, offline = false, check = () => true, timeout = 12000 } = {},
) {
  const demo = a.id === 'demo'
  if (offline && !demo) throw Error('Network disabled in tests.')
  if (demo ? j.kind !== 'sample' || j.url !== sandbox + '/jobs/' + j.key : !checkDestination(j, j.url))
    throw Error('Unexpected application destination.')
  const hints = demo ? {} : await current(j)
  const ctx = await (await browser()).newContext({ serviceWorkers: 'block', acceptDownloads: false })
  let submitted = false
  try {
    if (demo) await ctx.route('**/*', (route) => intercept(route, j.key, onPost))
    const page = await ctx.newPage()
    page.setDefaultTimeout(demo ? 1600 : 5500)
    let badge = false
    const validPage = () => (demo ? page.url() === j.url : checkDestination(j, page.url()))
    const response = await page
      .goto(j.url, { waitUntil: 'domcontentloaded', timeout: 25000 })
      .catch(() => null)
    if (!response || response.status() >= 500)
      throw Object.assign(Error('The employer’s site didn’t respond. Try again in a few minutes.'), {
        code: 'unreachable',
      })
    if (!validPage())
      throw Error('This employer sends applicants to a different site, so you’ll apply there.')
    const form = page.locator('form#application-form,form.application-form,form:has(input[type=file])')
    await form.waitFor({ state: 'visible' }).catch(() => {
      throw Error(
        j.kind === 'ashby'
          ? 'FieldApply can’t read this Ashby form yet.'
          : 'FieldApply couldn’t find an application form on this page.',
      )
    })
    if (!demo) await page.waitForTimeout(1200)
    const observe = async () => {
      badge = !send && (await watched(page))
      if (!validPage() || (!badge && (await gate(page))))
        throw Error('This form checks that you’re a person or asks you to sign in.')
      const view = await form.evaluate(readControls, hints)
      if (!view.submit || new URL(view.action).origin !== new URL(j.url).origin)
        throw Error('FieldApply can’t tell how this form is sent, so it leaves it to you.')
      // Greenhouse's dial-code selector is separate from its public form API.
      // Read the choices rather than inferring a country from a license or phone.
      const country = view.fields.find(
        (f) => f.key === 'q:country' && f.type === 'combo' && !f.options.length,
      )
      if (country && j.kind === 'greenhouse' && country.required) {
        const el = locate(form, country.ref)
        await el.click()
        const options = page.getByRole('option')
        await options.first().waitFor({ state: 'visible', timeout: 2500 })
        const labels = (await options.allInnerTexts()).map((s) => s.trim()).filter(Boolean)
        await el.press('Escape')
        if (labels.length && new Set(labels).size === labels.length) {
          country.options = labels
          hints.country = { choices: labels, label: country.label, required: true }
        }
      }
      const result = plan(a, j, view.fields)
      if (badge)
        return {
          handoff: result.ask.filter((f) => f.label).map(({ label, required }) => ({ label, required })),
        }
      if (result.issues.length) throw Error(result.issues.join(' '))
      return result
    }
    const review = await observe()
    if (review.handoff)
      return {
        status: 'manual',
        asks: review.handoff,
        note: 'This form watches for automated visitors, so you send it yourself.',
      }
    if (send && j.review && j.review.signature !== review.signature)
      return { status: 'questions', review, note: 'The employer changed this form. Review before applying.' }
    if (!send || review.ask.length) return { status: review.ask.length ? 'questions' : 'ready', review }
    if (!begin || !check() || !a.resume?.data) throw Error('Automation paused or résumé missing.')
    // No uploads or typing in preview. For live runs recheck after changes
    // and stop before submission if a conditional question appeared.
    for (const f of [...review.fill].sort((a, b) => Number(a.type === 'file') - Number(b.type === 'file'))) {
      if (!check() || !validPage()) throw Error('Stopped before submission.')
      await applyValue(form, f, a)
    }
    await page.waitForTimeout(demo ? 60 : 1600)
    const final = await observe()
    if (final.signature !== review.signature || final.ask.length)
      throw Error('The form changed after filling. Please finish on the employer site.')
    for (const f of final.fill)
      if (!(await verify(form, f, a))) throw Error('Could not verify ' + f.label + '. No submit click.')
    if (!(await form.evaluate((el) => el.checkValidity())))
      throw Error('Employer validation needs attention. No submit click.')
    const submit = form.locator('[data-fa-send="true"]')
    if (!(await submit.isEnabled()) || !check() || !validPage() || (await gate(page)))
      throw Error('Submit unavailable or automation paused.')
    const success =
      /^(?:your )?application (?:has been |was )?(?:submitted|received)(?: successfully)?[.!]?$|^thank you for applying[.!]?$|^we(?:'ve| have) received your application[.!]?$/i
    if (await page.getByText(success).first().isVisible())
      throw Error('Pre-existing confirmation. Check the employer site.')
    // Synchronous durable attempt before the only final click. Never auto-retry.
    begin(
      final.fill.map((f) => ({
        label: f.label,
        source: f.source,
        value: f.value ?? `${resumeName} (your file ${a.resume.name})`,
      })),
    )
    submitted = true
    await submit.click({ timeout: 5000 })
    await page
      .getByText(success)
      .first()
      .waitFor({ state: 'visible', timeout: demo ? 700 : timeout })
    if (
      new URL(page.url()).origin !== new URL(j.url).origin ||
      (await submit.isVisible()) ||
      (await gate(page))
    )
      throw Error('No reliable employer confirmation.')
    return {
      status: 'submitted',
      note: demo ? 'Practice receipt verified' : 'Employer confirmation displayed',
    }
  } catch (err) {
    if (submitted)
      return {
        status: 'uncertain',
        note: 'Submission attempted. Check your email or the employer portal before taking any further action.',
      }
    if (err.code) throw err
    const timed =
      err.name === 'TimeoutError' || /locator\.\w|page\.\w|strict mode|Target closed/i.test(err.message)
    return {
      status: 'manual',
      note: timed ? 'FieldApply couldn’t work through this form safely.' : err.message.slice(0, 260),
    }
  } finally {
    await ctx.close().catch(() => {})
  }
}
