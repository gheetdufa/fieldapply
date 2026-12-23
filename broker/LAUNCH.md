# Launch public signup

Keep the GitHub repo and hosting project private. Distribute the desktop ZIP. Only the account and credit service should be hosted. It never needs an applicant's local files. Deployment and API usage can cost money.

## FieldApply production

Use [fieldapply.com/signup](https://fieldapply.com/signup) for sign-in and `https://fieldapply.com` as the desktop sponsor URL. The Google web callback is `https://fieldapply.com/auth/google`. Turnstile must accept `fieldapply.com` and the server must verify that exact hostname and the `fieldapply_signup` action.

When moving hosts, add the new domain in Railway on the existing service port. Copy both the apex CNAME and ownership TXT record from Railway to the DNS provider. Verify HTTPS on `/healthz` before switching `FIELDAPPLY_PUBLIC_ORIGIN`. Add the new Google callback and Turnstile hostname before the switch. Afterward, verify the sign-in page reaches Google and remove the old provider entries. Keep the Railway hostname attached for existing links and clients. Visits to `/` and `/signup` on any other public name that reaches the service, such as the previous Railway hostname or `www`, redirect to the configured origin. A proxy in front must pass the visitor's original `Host` header, or these redirects would loop. Never forward OAuth codes or form submissions across origins.

Desktop credentials are scoped to the sponsor URL. When switching an existing device to the new URL, sign in with the same Google account and reconnect it to keep the balance. Reconnecting replaces the previous device credential.

The home page at `/` explains the app and includes the same sign-in form as `/signup`. Both load only the Turnstile script from another origin.

## 1. Prepare an isolated host

1. In [Railway](https://railway.com/new), create a service from the private FieldApply repository. Use the root Dockerfile and one replica. Skip an initial deployment if the UI offers that option. An initial start without persistent storage will intentionally stop. Attach one [persistent volume](https://docs.railway.com/volumes) at `/data` and enable backups. Keep a single production database for all users. Never reset it to resolve a signup issue.
2. Under **Settings → Networking**, [generate an HTTPS domain](https://docs.railway.com/networking/public-networking). Copy the origin without a trailing slash. The included service listens on the injected port. Its only health response at `/healthz` is `{"ok":true}`. The desktop server is excluded from this build.
3. Only trusted owners should control deploys, PR previews, logs, shell access and the repository. Disable untrusted/preview builds with production secrets. Protect the production branch. At the edge, limit abusive IPs and request sizes. Keep request bodies, authorization headers, cookies and callback query strings out of logs. If using an external edge, restrict direct access around that edge. Retain protections in the application itself.

## 2. Configure public identity and bot checks

- Create a **Web application** in [Google Auth Platform](https://console.cloud.google.com/auth/clients). Use the **External** audience and only OpenID and email scopes. Add exactly `https://YOUR-HOST/auth/google` as an authorized redirect URI. Supply your real app information and privacy policy. Use test users before publishing the consent configuration for everyone. Follow [Google web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) and [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
- Create a managed widget in [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile). Restrict it to the exact sponsor hostname. FieldApply [checks the token server-side](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) along with the hostname and action. Public signup rejects missing settings and Cloudflare's testing keys.
- In Railway, open the **credit service → Variables → New Variable**. Set the variables below. Use the three-dot menu to [seal each secret](https://docs.railway.com/variables). Sealing hides the value from later UI retrieval. Code running in a build or deployment may still access it.

| Variable | Pilot value | Purpose |
|---|---|---|
| `FIELDAPPLY_PUBLIC_ORIGIN` | `https://YOUR-HOST` | The exact HTTPS origin, no path |
| `GOOGLE_CLIENT_ID` | Google web client ID | Sign-in |
| `GOOGLE_CLIENT_SECRET` | Seal this secret | Server-side code exchange |
| `TURNSTILE_SITE_KEY` | Widget site key | Browser challenge |
| `TURNSTILE_SECRET_KEY` | Seal this secret | Server verification |
| `FIELDAPPLY_BUDGET_USD` | `100` | Example lifetime allocation for five $20 grants, including refills |
| `FIELDAPPLY_DAILY_USD` | `1` | Shared rolling 24-hour spending ceiling including holds |
| `FIELDAPPLY_SIGNUPS_PER_DAY` | `5` | Maximum new sponsored accounts in 24 hours |
| `FIELDAPPLY_PUBLIC_SIGNUP` | `yes` | Enable the public sign-in page |
| `FIELDAPPLY_LIVE_BILLING` | `no` | Keep paid calls disabled during setup |
| `FIELDAPPLY_DOWNLOAD_URL` | unset | Optional HTTPS link to the desktop ZIP. Adds a Download button to the home page. Anyone can use it |

These are example limits. A positive lifetime cap is required and defaults to zero. The daily ceiling defaults to $1 and the new-account limit to five. Each new account reserves $20 of the lifetime cap, even if the person never connects a device. Account creation stops once another grant would exceed the cap. Existing users can reconnect without receiving a new grant. A person with multiple legitimate Google accounts can still use multiple signups. A bot can waste allocation slots even when actual spend is capped. Start small.

## 3. Test enrollment with billing off

Visit `https://YOUR-HOST/signup`. Complete Turnstile and Google sign-in. FieldApply verifies Google's UserInfo response using the access token obtained directly from the authorization-code exchange. It stores a stable pseudonymous Google subject and discards the Google email and tokens. Copy the one-use connection code into **Credits** on the local app. Codes expire in ten minutes. Connecting a new device replaces the prior token and public signing key. Signing in again preserves the balance. Each paid request requires a valid token, a signed request and a fresh nonce. A copied token alone cannot authorize calls. Theft of the whole local credential file can still compromise that account.

To package the desktop app, run this command on a trusted computer from the current repository, replacing the example origin. Only committed, explicitly listed app files and the public origin are included.

```sh
node bin/package-client.mjs https://YOUR-HOST
```

Share only `dist/FieldApply.zip`. Unzip on a second device, run `./fieldapply start` and choose **Credits**, then open the sign-in link. Check that a repeat login preserves credit and that no checklist can charge while billing is off. Never distribute a folder containing `data/`.

## 4. Enable paid use deliberately

Create a dedicated project and a restricted key on [OpenAI Platform](https://platform.openai.com/api-keys). Permit only the necessary Responses API and model access. Enable an enforced monthly spending limit and alerts in [project settings](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform) where available. Enforcement can lag. Verify the [model price](https://developers.openai.com/api/docs/models/gpt-5.4-mini) and availability. Use a separate project from any personal or unrelated usage.

**Put the OpenAI key only in Railway → credit service → Variables → New Variable → `OPENAI_API_KEY`. Seal it.** Never use an environment variable shared with unrelated services, agent chat, the local FieldApply app, a public build variable or the Git repository. Change `FIELDAPPLY_LIVE_BILLING` to `yes` and redeploy only when ready for actual charges. Compare the first real checklist with provider usage before widening access.

## 5. Control access

Run these inside the running service via [Railway SSH](https://docs.railway.com/guides/cli). `railway run` executes locally and would target the wrong database.

```sh
node broker/admin.mjs list
node broker/admin.mjs pause
node broker/admin.mjs resume
node broker/admin.mjs revoke ACCOUNT_ID
node broker/admin.mjs approve REQUEST_NUMBER 5
node broker/admin.mjs deny REQUEST_NUMBER
```

Pause stops new reservations and grants on the shared ledger without a redeploy. In-flight calls can finish. Revoke blocks repeat signup for that specific identity. To stop new public registrations while keeping existing accounts available, set `FIELDAPPLY_SIGNUPS_PER_DAY=0`. For suspected key exposure, revoke the provider key immediately. See the [owner guide](README.md) for usage units, refill rules, and interrupted charges.
