# Credits service

An optional server that pays for AI checklists of what a job posting asks for. Each person gets $20 of usage. FieldApply works without it.

It never receives résumés, profiles or answers. It is off until you set a budget, an OpenAI key and `FIELDAPPLY_LIVE_BILLING=yes`.

## Run it on Railway

1. Create a service from this repo. It uses the root `Dockerfile`. Keep one replica.
2. Attach a volume at `/data` and turn on backups. It holds every balance, so never reset it.
3. Add a domain. `/healthz` should return `{"ok":true}`.
4. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), create a web client with the redirect URI `https://YOUR-HOST/auth/google`.
5. In [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile), create a managed widget for your hostname.
6. Set the variables below and seal the secrets.
7. Test sign-up at `/signup` before you turn on billing.

| Variable | Example | What it does |
|---|---|---|
| `FIELDAPPLY_PUBLIC_ORIGIN` | `https://YOUR-HOST` | Public address, with no path |
| `FIELDAPPLY_PUBLIC_SIGNUP` | `yes` | Opens the site and sign-up |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Google sign-in |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | | Bot check |
| `FIELDAPPLY_BUDGET_USD` | `100` | Most you will ever grant. Defaults to 0 |
| `FIELDAPPLY_DAILY_USD` | `1` | Most spent in 24 hours, across everyone |
| `FIELDAPPLY_SIGNUPS_PER_DAY` | `5` | New accounts in 24 hours. 0 closes sign-up |
| `OPENAI_API_KEY` | | Set it only here |
| `FIELDAPPLY_LIVE_BILLING` | `no` | `yes` allows real charges |
| `FIELDAPPLY_DOWNLOAD_URL` | | Optional link to the app ZIP |

Also set a spending limit on the OpenAI project. These limits only cover charges made through this service.

To make a ZIP that connects to your service, run `node bin/package-client.mjs https://YOUR-HOST`.

## Run it yourself

Use Node 24 or later:

```sh
FIELDAPPLY_BUDGET_USD=100 node broker/server.mjs
```

It listens on `127.0.0.1:4250`. Put it behind an HTTPS proxy that passes the original `Host` header and limits requests per IP address. Set `FIELDAPPLY_LEDGER_DIR` to a private, backed-up folder.

## Manage accounts

On Railway, run these inside the service with `railway ssh`. `railway run` would use the wrong database.

```sh
node broker/admin.mjs list                 # accounts, spending and requests
node broker/admin.mjs pause                # stop new charges and grants
node broker/admin.mjs resume
node broker/admin.mjs invite USER_ID       # one-time code, valid for 24 hours
node broker/admin.mjs reissue USER_ID      # new code, same balance
node broker/admin.mjs revoke USER_ID
node broker/admin.mjs approve REQUEST 5    # add $5
node broker/admin.mjs deny REQUEST
node broker/admin.mjs reconcile USER_ID NONCE MICRODOLLARS
```

Amounts in `list` are millionths of a dollar. If a charge is unclear, its full hold is kept. Use `reconcile` only when you know the real cost.

If a key leaks, revoke it at OpenAI first.
