# Owner guide for sponsored job briefs

**For public access, follow the [Railway, Google and Turnstile launch guide](LAUNCH.md).** The setup below covers self-hosting or private invitations.

This optional service pays for one feature, a checklist of requirements from a public job posting. All other FieldApply functions run without it. A $20 allowance is an internal usage limit. It has no cash value and does not pay for the user's Codex or Claude Code session. Issuing an invitation reserves part of your lifetime budget. It does not deposit funds into a provider account.

**Default state is off.** The app can run without a sponsor URL. The broker needs a positive budget, a server-side key and an explicit live switch before it can call OpenAI. No payment or hosting is configured by this repository.

## Owner setup

1. Use a private, trusted host with a current Node 24+ release and persistent storage. Keep this process under its own operating system account, separate from the desktop app and coding agents. Use a dedicated provider project with limited permissions and billing alerts. Keep `OPENAI_API_KEY` in the broker service's secret manager. Never put it in a shell command, public client build, Git, invite, URL or agent chat. Follow [OpenAI’s key safety guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
2. Set `FIELDAPPLY_LEDGER_DIR` to a private, backed-up directory outside the checkout. The default is `broker/data`. Set `FIELDAPPLY_BUDGET_USD` to a whole-dollar lifetime **allocation** cap. Use the same directory and cap for the broker and administrator CLI. An example cap of `100` allows five $20 grants or four grants with $20 left for refills. Existing grants, outstanding or expired invites and revoked accounts all count. Lowering the cap below the allocation blocks new calls. Use one authoritative SQLite file on one host. Losing it or restoring a stale copy can allow repeat spending.
3. Start `node broker/server.mjs` from the project root. It listens on `127.0.0.1:4250`. Put it behind a properly configured HTTPS reverse proxy on a dedicated origin. For invitation-only operation allow GET on `/healthz` and POST requests to `/redeem`, `/balance`, `/request` and `/brief`. For public signup also allow GET on `/`, `/signup` and `/auth/google`, plus POST on `/signup` with a 4 KB form limit, and pass the visitor's original `Host` header. Set 1 KB JSON body limits, per-IP request limits (especially on redemption), header and connection timeouts, and an upstream response timeout over 50 seconds. Disable logging of request/response bodies, auth headers and query strings. Never expose the local application on port 4248. Restrict outbound connections to the required provider and public ATS hosts. The JSON API rejects browser Origin headers and ignores forwarded client addresses.
4. Verify the TLS proxy, permissions, provider pricing, balances, backups and emergency stop before a supervised pilot. Only when ready to incur charges, enable `FIELDAPPLY_LIVE_BILLING=yes` in the isolated service and restart it. Stop the service to halt new calls immediately. Unset the live flag before restarting in paused mode. Rotate the key at the provider on suspected exposure. A provider request already accepted can still incur cost.
5. For private invitations give each verified person a single stable, opaque account ID and issue one invite. Send the HTTPS origin and the code through a private channel. Codes are bearer secrets. A stolen unused code can be redeemed by its holder. Owner verification is what prevents the same person getting multiple grants under different IDs.

## Manage access

Run these on the owner host, from the project root. No administrator operations are exposed over HTTP. Use your own user IDs and the pending request numbers from `list`. The CLI prints an invite once. Avoid shared terminals, recording and logs.

```sh
node broker/admin.mjs invite user_001
node broker/admin.mjs list
node broker/admin.mjs pause
node broker/admin.mjs resume
node broker/admin.mjs approve 1 5
node broker/admin.mjs deny 2
node broker/admin.mjs revoke user_001
node broker/admin.mjs reissue user_001
```

- `invite` allocates $20 once per normalized ID. Codes expire in 24 hours. Redeeming one replaces it with a 30-day access token. The broker saves hashes of codes and tokens plus the device public signing key. `revoke` blocks access and invalidates outstanding codes. `reissue` invalidates prior access and creates a new invite for the same balance. It also re-enables a revoked account. Use it for expiration or device replacement. Review existing pending refill requests after a compromise.
- `list` shows grants, spending including holds, pending requests and exceptional charges. Money fields are **millionths of a US dollar**. Times are Unix milliseconds. The owner must check this queue. There are no automatic emails or grants. Requests open with $5 or less remaining, once per day, one pending request per person. An approval can grant $1–$20, subject to the same budget.
- A public-board failure before contacting OpenAI releases the hold. An uncertain provider response or process interruption retains the full cent. If independent billing evidence confirms the amount, run `node broker/admin.mjs reconcile USER_ID NONCE MICRODOLLARS` with the ID and nonce from `list`. Only unknown or interrupted holds older than two minutes can be adjusted after an interruption. Use zero only when you know there was no charge. This operation cannot be repeated. With no evidence, keep the hold. Overruns freeze calls until an owner reviews pricing and the ledger.

## Applicant setup

Use the trusted sponsor's exact HTTPS origin, with no path or credentials. From the FieldApply checkout, stop any previous server and start the app with the address supplied by the owner.

```sh
FIELDAPPLY_BROKER_URL=https://sponsor.example ./fieldapply start
```

Open **Credits**, check the hostname and enter the one-time code. Open a supported job, expand **AI checklist** and choose **Make a checklist**. Each click sends the public posting ID and a request ID with the signed access headers to the sponsor. The sponsor sees your account and which jobs you request. The sponsor re-fetches the posting and sends a bounded excerpt of public text to OpenAI. It may miss information in longer postings. The checklist is advisory. It cannot update form answers or run the queue. **Ask for more credit** sends an approval request to the owner.

The local token and private signing key are stored unencrypted in a user-only file in `data/`, scoped by service origin and local profile. Other processes running as you could read it. **Disconnect this computer** removes that copy. Have the owner revoke compromised access. Never enter an OpenAI key into the app.

## Cost controls and limitations

The service allows no caller-selected prompt, model, destination, usage or price. It supports Greenhouse, Lever, Ashby and Recruitee identifiers. Each attempt gets a unique account-scoped nonce and a transactional $0.01 reservation. The fixed [GPT-5.4 mini snapshot](https://developers.openai.com/api/docs/models/gpt-5.4-mini) uses [Responses](https://platform.openai.com/docs/api-reference/responses/create) with no tools, `store: false`, a 6,400-byte posting excerpt and at most 700 output tokens. Standard per-million prices in code are $0.75 input, $0.075 cached input and $4.50 output. The broker rounds reported usage up to the next millionth of a dollar. Check these rates against the actual project before enabling billing. Provider price changes, surcharges and account compromise can make the invoice differ from this ledger. The ledger cannot cap charges made elsewhere with the same provider key.

An additional shared rolling ceiling defaults to $1 per 24 hours and is configurable using `FIELDAPPLY_DAILY_USD`. Each user gets at most one active reservation, five attempts per minute and 100 daily. Global bounds are eight concurrent attempts, 40 per minute and 2,000 daily. Repeated uncertain outcomes trigger a cooldown. The broker rejects repeated nonces and limits repeated calls for one listing. These limits reduce abuse. They cannot rule out credential theft, denial of service, hostile content in job ads or abuse by people you invite. Keep HTTPS, monitoring, safe logging, identity verification and provider-side controls in place. Run `node --test tests/credits.test.mjs` with no real credentials to verify the offline paths.

