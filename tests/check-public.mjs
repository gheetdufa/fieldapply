// Optional read-only probe. No personal profile is opened. GET public job pages
// only. Parse the returned HTML in a JS-disabled page without a network.
import { browser, closeBrowser } from '../lib/browser.mjs'
import { discover, current, getJSON } from '../lib/boards.mjs'
import { newProfile } from '../lib/domain.mjs'
import { readControls } from '../lib/controls.mjs'
import { plan } from '../lib/answers.mjs'
const profile = newProfile()
const { jobs, stats } = await discover(profile, {}, getJSON)
console.table(stats)
console.log(jobs.length + ' title/description matches, before checking credentials.')
try {
  const ctx = await (await browser()).newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  await ctx.route('**/*', (r) => r.abort())
  const page = await ctx.newPage()
  for (const slug of ['prosperhealth', 'talkspacetherapist', 'blackbirdhealth', 'moodhealth', 'lifestance']) {
    const job =
      jobs.find((j) => j.slug === slug && /\bLCSW\b/i.test(j.title)) || jobs.find((j) => j.slug === slug)
    if (!job) {
      console.log(slug, 'no sample')
      continue
    }
    try {
      const hints = await current(job)
      const res = await fetch(job.url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      })
      if (!res.ok) throw Error('Public page unavailable: ' + res.status)
      await page.setContent(await res.text())
      const view = await page
        .locator('form#application-form')
        .evaluate(readControls, hints, { timeout: 2500 })
      const result = plan({ id: 'read-only', profile }, job, view.fields)
      const duplicates = result.ask.filter((f, i, x) => x.some((g, k) => k < i && g.label === f.label))
      const unexpected = view.fields.filter((f) => f.type === 'text' && f.key === 'q:' + f.label)
      console.log(job.url, {
        recognized: view.submit && !result.issues.length,
        questions: result.ask.length,
        duplicates: duplicates.length,
        anonymous: unexpected.length,
        issues: result.issues,
      })
    } catch (e) {
      console.warn(job.url, e.message.slice(0, 140))
    }
  }
} finally {
  await closeBrowser()
}
