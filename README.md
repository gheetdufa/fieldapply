# FieldApply

A local job search and application queue. Clinical social work is the first preset. Software engineering, business operations and a custom search use the same form reader and submission safeguards.

## Run it on this Mac

Double-click **Open FieldApply.command** in Finder or run `node server.mjs` from this folder. Open [FieldApply](http://127.0.0.1:4248). Keep the server window open. Control-C stops it. The app does not start on login.

1. Choose **Try a practice run** and then **Run simulation**. The browser sends one synthetic PDF to a mock endpoint, leaves two forms waiting for answers and stops on a verification challenge. Open Outpatient Therapist to try the license question. Approve an answer and run the simulation again. Practice data lives only in memory.
2. Go back to **Profile & search**. Enter the applicant's own information, upload her PDF (5 MB maximum) and enter exact license designations, issuing states, dates and status. There are no default locations or workplace preferences. Use a different profile for each applicant. Each profile has an independent history, so avoid duplicate profiles for the same person.
3. **Save & find jobs** reads public employer boards. It does not apply. A match is a candidate for review. Read the employer's qualifications, review the work setting and verify any required experience, location, contract terms and credentials. Review the suggested boards before activating automation. Remove any you do not want. A job URL adds the employer's whole board.
4. Open a job and choose **Check application form** to inspect without entering any answers or uploading a PDF. An employer page may load its own scripts. Review the fields and approve the application to queue it. Mark previously submitted roles **I applied elsewhere**. A sign-in, CAPTCHA, extra attachment or unsupported field may need manual completion.
5. When ready to send real applications, choose **Enable auto-apply** and type **APPLY**. Only do this with the applicant's permission and where automation is permitted. This starts work immediately. A match passing all checks can be submitted without further interaction. Approving an answer while active can send immediately. A site may receive contact information or a PDF while the form is being filled, before the final click.
6. Use **Pause now** to stop pending work. Closing the tab does not stop the server. A click already made cannot be undone. Live automation starts off after every restart. Profile saves pause that profile and profile changes invalidate its pending approvals.

## What gets automated

- A session can run one active applicant. Discovery refreshes hourly. Every five minutes the queue looks at up to 12 eligible jobs, with approved roles first. The default cap is three submit attempts per profile per local day. It counts ambiguous attempts. A closed laptop, sleep, server shutdown or connection failure can interrupt the schedule.
- The clinical preset searches eight boards. Titles, descriptions, exclusions, workplace, location and license evidence are used for screening. Candidate residence is distinct from license jurisdiction. A state in a listing does not certify eligibility. The matching rules are conservative heuristics, not a credential verification service. Multiple licenses can be entered. No state database or compact is queried.
- Clinical roles require a current applicant-confirmed independent license and by default a fit review per posting. The opt-in exact-match setting permits a narrower automated path with a matching state and license requirement. It never answers a credential question. Other fields can require an active license too. Locations apply to the posting's location text, so a city filter can omit remote jobs.
- Only narrowly recognized contact fields use profile data. Required custom questions and sensitive prompts go back to the applicant. Optional blanks stay unanswered. Credentials, attestations, work authorization, insurance and experience are never generated from a résumé or title. Approved answers are tied to the profile, résumé, listing, field labels and choices. Changed requirements may require manual review. The applicant is responsible for verifying any entered answers.
- Each board, employer token and posting ID identifies one job. Different requisitions at the same company are allowed. Reposts with new IDs or duplicates across platforms may need manual skipping.
- An attempt is recorded before clicking. A specific confirmation message and disappearance of the submit control are required for a confirmed result. An ambiguous receipt or interruption locks that job against automatic retries. Check email and the portal before doing anything else. A confirmation is evidence from the page, not independent verification of the employer's database.
- Greenhouse, Lever and Ashby provide discovery. The browser attempts supported single-page forms on canonical ATS hosts. Coverage varies by employer and dynamic forms may require manual work. Lever discovery rotates through one page of 150 per refresh. Older Lever roles may remain listed until checked. Custom portals, Workday, iCIMS, LinkedIn, multi-step flows, email verification and CAPTCHA challenges are not automated. No attempt is made to bypass them.

## Local data and dependencies

Node 22+ runs the server. The form reader uses existing Playwright and Chromium. It looks for Playwright locally first and then in the neighboring `../auto_apply/node_modules`. No packages, extensions or login services are installed by FieldApply. There are no LLM requests, API subscriptions or paid data feeds. Moving this folder to another machine may require providing Playwright and Chromium separately.

The app listens only on 127.0.0.1. The local file `data/profiles.json` contains the résumé, profile details, listings, approvals and answer history. The file is restricted to the current user and is **not encrypted**. There is no login within the Mac account. Use a trusted account. Do not include patient data. Keep this folder private and do not sync data to Git. With the server stopped, move the data folder to a secure backup if needed. Losing it also loses duplicate protection. Opening an employer page makes a network request to that site. No applicant data is included in public board searches.

## Verification

- `node --test --test-concurrency=1 tests/*.test.mjs` runs offline. Tests use fictional profiles, temporary storage, fake drivers, a loopback UI and intercepted browser requests to example.invalid. They cover negative license answers, multiple-choice forms, dynamic changes, stale approvals, daily limits, restart locks, pause, duplicate handling and mobile layout.
- `node tests/check-public.mjs` is optional. It makes read-only GET requests to public job boards and sample job pages. It parses HTML locally with page scripts disabled and browser network requests blocked. It never loads the applicant database or attempts submission.
- Actual employer acceptance is untested. For a future supervised pilot, compare reviewed answers against the applicant's own records and compare confirmation screens to employer emails. Track coverage, wrong matches, manual handoffs and ambiguous receipts by platform. Stop and investigate any invented answer, duplicate or incorrect success status before increasing volume.

## Effort estimate

This is a working local prototype. A planning estimate for one developer is 5–10 additional working days for supervised validation and fixes across a selected set of LCSW employers, depending on access to representative forms and authorized submissions. Broader hospital coverage with account-based portals could add 3–6 weeks or more and ongoing maintenance. Some employers will continue to require a person to finish.

