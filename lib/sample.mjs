import { newProfile, hash, jobVersion } from './domain.mjs'

// No callbacks to real endpoints. The browser fulfills these requests in process.
export const sandbox = 'https://example.invalid'
export function sampleJob(
  key,
  title = 'Clinical Social Worker',
  company = 'Willow Counseling',
  location = 'Albany, New York',
  mode = 'Hybrid',
) {
  const j = {
    id: 'sample:' + key,
    kind: 'sample',
    key,
    title,
    company,
    location,
    mode,
    url: sandbox + '/jobs/' + key,
    description:
      'This is a simulated employer. An active New York LCSW license is required. Provide individual care, collaborate with the care team and document progress. Applicants should verify schedule and eligibility.',
  }
  return { ...j, version: jobVersion(j) }
}
export function sample() {
  const buffer = Buffer.from('%PDF-1.4\n% Synthetic test resume. No real applicant.\n%%EOF')
  const profile = {
    ...newProfile(),
    allowExact: true,
    first: 'Sam',
    last: 'Sample',
    city: 'Albany',
    residence: 'New York',
    country: 'United States',
    email: 'sam@example.invalid',
    phone: '2025550117',
    credentials: [{ type: 'LCSW', state: 'NY', expires: '2099-12-31', active: true, independent: true }],
  }
  const jobs = [
    sampleJob('simple', 'Licensed Clinical Social Worker'),
    sampleJob('license', 'Outpatient Therapist', 'Aster Health', 'New York', 'Remote'),
    sampleJob('choices', 'Behavioral Health Clinician', 'Cedar Clinic', 'Buffalo, New York', 'On-site'),
    sampleJob('challenge', 'Clinical Social Worker', 'Lakeview Care', 'Syracuse, New York', 'Hybrid'),
  ]
  return {
    id: 'demo',
    label: 'Practice profile',
    profile,
    resume: { name: 'Sample.pdf', sha: hash(buffer), data: buffer.toString('base64') },
    jobs: jobs.map((j) => ({ ...j, status: 'new' })),
    history: [],
    stats: [],
  }
}
const examples = {
  license:
    '<label>Please confirm you have: An independent clinical license to practice in good standing (without need for clinical supervision).* <select name="confirm" required><option value="">Select</option><option>Yes</option><option>No</option></select></label>',
  choices:
    '<fieldset><legend>Which shifts are you available for? *</legend><label><input type="checkbox" name="shift" value="day">Day</label><label><input type="checkbox" name="shift" value="evening">Evening</label></fieldset><label>How many years of clinical experience do you have? <input type="number" min="0" name="years" required></label>',
  challenge: '<div role="alert">Please verify you are human</div>',
  changed: '<label>License number<input name="secret" required></label>',
  conditional:
    '<label>First appointment<input name="day" hidden></label><script>document.querySelector("#email").oninput=()=>{const el=document.querySelector("[name=day]");el.hidden=false;el.required=true}</script>',
  radio:
    '<fieldset><legend>Do you have malpractice insurance? *</legend><label><input type="radio" name="ins" value="yes" required>Yes</label><label><input type="radio" name="ins" value="no">No</label></fieldset>',
  combo:
    '<label for="answer">License type *</label><input id="answer" role="combobox" required><div id="opts" hidden><button type="button" role="option" onclick="answer.value=this.innerText;opts.hidden=true">LCSW</button></div><script>answer.onclick=()=>opts.hidden=false</script>',
  extra: '<label>License scan<input type="file" name="license" required></label>',
}
export const fakeForm = (key) =>
  '<!doctype html><h1>Practice job</h1><form id="application-form" method="post" enctype="multipart/form-data" action="/receipt/' +
  key +
  '"><label>First Name<input required name="first"></label><label>Last Name<input required name="last"></label><label>Email<input required name="email" id="email" type="email"></label><label>Phone<input type="tel" name="phone"></label><label>Resume/CV<input type="file" id="resume" name="resume" required></label>' +
  (examples[key] ?? '') +
  '<button type="submit">Submit application</button></form>'
export async function intercept(route, key, onPost) {
  const req = route.request()
  const url = new URL(req.url())
  if (url.origin !== sandbox) return route.abort()
  if (url.pathname === '/jobs/' + key && req.method() === 'GET')
    return route.fulfill({ contentType: 'text/html', body: fakeForm(key) })
  if (url.pathname === '/receipt/' + key && req.method() === 'POST') {
    onPost?.(req.postDataBuffer())
    return route.fulfill({
      contentType: 'text/html',
      body:
        key === 'uncertain'
          ? '<h2>Thank you for visiting</h2>'
          : '<h2>Application submitted successfully</h2>',
    })
  }
  return route.abort()
}
