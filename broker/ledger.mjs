import { deviceKey, verifyRequest } from '../lib/device.mjs'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'

export const dollar = 1000000
export const hold = 10000 // one cent, in millionths of a dollar
const day = 86400000
const hash = (s) => createHash('sha256').update(s).digest('hex')
const secret = (prefix) => prefix + randomBytes(32).toString('hex')
// `kind` lets the public site explain a refusal to a visitor in its own words.
export class CreditError extends Error {
  constructor(message, kind) {
    super(message)
    this.kind = kind
  }
}
// The app recognizes the start of this message, including copies already handed out.
function check(ok, message = 'Access denied. Check your invite or reconnect.', kind) {
  if (!ok) throw new CreditError(message, kind)
}
function accountId(ref) {
  check(typeof ref === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(ref), 'Use a stable, opaque user ID.')
  return ref.toLowerCase()
}
export function ledger({ dir, budget = 0, daily = 1, signupLimit = 5, now = Date.now }) {
  check(/^(0|[1-9]\d{0,5})$/.test(String(budget)), 'Set a whole dollar lifetime budget.')
  check(/^(0|[1-9]\d{0,4})$/.test(String(daily)), 'Set a whole dollar daily ceiling.')
  check(/^(0|[1-9]\d{0,3})$/.test(String(signupLimit)), 'Set a whole number of daily public signups.')
  const cap = Number(budget) * dollar,
    dailyCap = Number(daily) * dollar
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'credits.sqlite')
  const db = new DatabaseSync(path)
  chmodSync(path, 0o600)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;')
  db.exec(
    'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, grant_usd INTEGER NOT NULL, invite TEXT UNIQUE, expiry INTEGER, token TEXT UNIQUE, expires INTEGER, activated INTEGER, disabled INTEGER NOT NULL DEFAULT 0);' +
      'CREATE TABLE IF NOT EXISTS requests (number INTEGER PRIMARY KEY, id TEXT REFERENCES accounts, ts INTEGER, decision TEXT, extra INTEGER);' +
      'CREATE TABLE IF NOT EXISTS usage (id TEXT REFERENCES accounts, nonce TEXT, job TEXT, ts INTEGER, cost INTEGER, state TEXT, PRIMARY KEY(id,nonce));' +
      'CREATE TABLE IF NOT EXISTS controls (name TEXT PRIMARY KEY);' +
      'CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY REFERENCES accounts, created INTEGER, last_login INTEGER);' +
      'CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY REFERENCES accounts, public_key TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS receipts (id TEXT REFERENCES accounts, nonce TEXT, ts INTEGER, PRIMARY KEY(id,nonce));' +
      'CREATE INDEX IF NOT EXISTS receipts_time ON receipts(ts);' +
      'CREATE INDEX IF NOT EXISTS usage_time ON usage(ts);',
  )
  const one = (q, ...args) => db.prepare(q).get(...args)
  const run = (q, ...args) => db.prepare(q).run(...args)
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const allocated = () => one('SELECT coalesce(sum(grant_usd),0) n FROM accounts').n
  const paused = () => !!one("SELECT 1 FROM controls WHERE name='paused'")
  function available(amount) {
    check(!paused(), 'The sponsor has paused credits. Try again later.', 'none')
    check(allocated() + amount <= cap && cap > 0, 'The sponsor’s budget has no room for this.', 'none')
    check(
      !one("SELECT 1 FROM usage WHERE state='overrun'"),
      'Credits are paused while the sponsor checks a charge.',
      'none',
    )
  }
  function user(token) {
    check(typeof token === 'string' && /^fa_[\da-f]{64}$/.test(token))
    const a = one(
      'SELECT id,grant_usd FROM accounts WHERE token=? AND expires>? AND disabled=0',
      hash(token),
      now(),
    )
    check(a)
    return a
  }
  function balance(a) {
    const spent = one('SELECT coalesce(sum(cost),0) n FROM usage WHERE id=?', a.id).n
    const request = one('SELECT decision,ts FROM requests WHERE id=? ORDER BY number DESC LIMIT 1', a.id)
    const remaining = Math.max(0, a.grant_usd - spent)
    const pending = request?.decision === 'pending'
    // When the daily limit on asking ends, for someone low enough to ask.
    const nextRequest = remaining <= 5 * dollar && !pending ? (request?.ts ?? 0) + day : null
    return {
      remaining,
      granted: a.grant_usd,
      pending,
      declined: request?.decision === 'denied',
      nextRequest,
      canRequest: nextRequest !== null && nextRequest <= now(),
    }
  }
  return {
    close: () => db.close(),
    pause(value) {
      if (value) run("INSERT OR IGNORE INTO controls VALUES ('paused')")
      else run("DELETE FROM controls WHERE name='paused'")
    },
    signup(identity) {
      check(
        identity?.email_verified === true &&
          typeof identity.email === 'string' &&
          identity.email.includes('@') &&
          typeof identity.sub === 'string' &&
          /^[a-zA-Z0-9_-]{1,255}$/.test(identity.sub),
        'Google hasn’t verified this account’s email. Use another Google account.',
      )
      // Stable subject from server-authenticated Google UserInfo. Do not retain email or access tokens.
      const id = 'g_' + hash('https://accounts.google.com/' + identity.sub).slice(0, 48)
      const code = secret('invite_')
      return tx(() => {
        const t = now()
        const member = one(
          'SELECT a.disabled,m.last_login FROM accounts a JOIN members m ON m.id=a.id WHERE a.id=?',
          id,
        )
        if (member) {
          check(!member.disabled, 'Contact the sponsor about this account.', 'off')
          check(t >= member.last_login + 30000, 'Please wait 30 seconds before reconnecting.', 'wait')
          run('UPDATE members SET last_login=? WHERE id=?', t, id)
        } else {
          check(
            one('SELECT count(*) n FROM members WHERE created>?', t - day).n < Number(signupLimit),
            'Public signup limit reached. Please try again tomorrow.',
            'today',
          )
          available(20 * dollar)
          run('INSERT INTO accounts (id,grant_usd) VALUES (?,?)', id, 20 * dollar)
          run('INSERT INTO members VALUES (?,?,?)', id, t, t)
        }
        // Keep an existing device connected until the new code is actually redeemed.
        run('UPDATE accounts SET invite=?,expiry=? WHERE id=?', hash(code), t + 600000, id)
        return { code, returning: !!member }
      })
    },
    invite(ref, reissue = false) {
      const id = accountId(ref),
        code = secret('invite_')
      return tx(() => {
        const exists = one('SELECT 1 FROM accounts WHERE id=?', id)
        if (reissue) check(exists, 'Unknown user.')
        else {
          check(!exists, 'Already issued. Reissue to rotate access without a new allowance.')
          available(20 * dollar)
          run('INSERT INTO accounts (id,grant_usd) VALUES (?,?)', id, 20 * dollar)
        }
        run(
          'UPDATE accounts SET invite=?,expiry=?,token=NULL,disabled=0 WHERE id=?',
          hash(code),
          now() + day,
          id,
        )
        return code
      })
    },
    revoke(ref) {
      check(
        run('UPDATE accounts SET token=NULL,invite=NULL,disabled=1 WHERE id=?', accountId(ref)).changes,
        'Unknown user.',
      )
    },
    authenticate(token, path, body, headers) {
      const a = user(token)
      const key = one('SELECT public_key FROM devices WHERE id=?', a.id)?.public_key
      check(
        verifyRequest(key, token, path, body, headers, now()),
        'Device verification failed. Check your clock or reconnect.',
      )
      tx(() => {
        run('DELETE FROM receipts WHERE ts<?', now() - 240000)
        check(
          run('INSERT OR IGNORE INTO receipts VALUES (?,?,?)', a.id, headers['x-fa-once'], now()).changes ===
            1,
          'Duplicate request.',
        )
      })
    },
    redeem(code, publicKey) {
      check(deviceKey(publicKey), 'Valid device required.')
      const refused = 'This code is wrong, expired or already used. Get a new one from your sponsor.'
      check(typeof code === 'string' && /^invite_[\da-f]{64}$/.test(code), refused)
      return tx(() => {
        const token = secret('fa_')
        check(
          run(
            'UPDATE accounts SET invite=NULL,token=?,expires=?,activated=coalesce(activated,?) WHERE invite=? AND expiry>? AND disabled=0',
            hash(token),
            now() + 30 * day,
            now(),
            hash(code),
            now(),
          ).changes === 1,
          refused,
        )
        const account = user(token)
        run('INSERT OR REPLACE INTO devices VALUES (?,?)', account.id, publicKey)
        return { token, ...balance(account) }
      })
    },
    balance: (token) => balance(user(token)),
    request(token) {
      return tx(() => {
        const a = user(token)
        check(balance(a).canRequest, 'Request more at $5 or less, once per day, with no pending request.')
        run("INSERT INTO requests (id,ts,decision) VALUES (?,?,'pending')", a.id, now())
        return balance(a)
      })
    },
    list() {
      return {
        cap,
        signupLimit: Number(signupLimit),
        signups24h: one('SELECT count(*) n FROM members WHERE created>?', now() - day).n,
        paused: paused(),
        dailyCap,
        spent24h: one('SELECT coalesce(sum(cost),0) n FROM usage WHERE ts>?', now() - day).n,
        allocated: allocated(),
        accounts: db
          .prepare(
            'SELECT id,grant_usd,activated,disabled,expires,(SELECT coalesce(sum(cost),0) FROM usage u WHERE u.id=a.id) spent FROM accounts a',
          )
          .all(),
        requests: db.prepare("SELECT * FROM requests WHERE decision='pending'").all(),
        exceptions: db
          .prepare("SELECT id,nonce,ts,cost,state FROM usage WHERE state IN ('held','unknown','overrun')")
          .all(),
      }
    },
    decide(number, amount) {
      check(/^[1-9]\d{0,8}$/.test(String(number)), 'Invalid request ID.')
      check(
        amount === null || (/^[1-9]\d?$/.test(String(amount)) && Number(amount) <= 20),
        'Approve 1–20 whole dollars.',
      )
      return tx(() => {
        const row = one("SELECT id FROM requests WHERE number=? AND decision='pending'", Number(number))
        check(row, 'Request is missing or already decided.')
        const extra = Number(amount) * dollar
        if (extra) {
          available(extra)
          check(
            run('UPDATE accounts SET grant_usd=grant_usd+? WHERE id=? AND disabled=0', extra, row.id).changes,
            'Account disabled.',
          )
        }
        run(
          'UPDATE requests SET decision=?,extra=? WHERE number=?',
          extra ? 'approved' : 'denied',
          extra,
          Number(number),
        )
      })
    },
    reconcile(ref, nonce, amount) {
      const id = accountId(ref)
      check(
        /^(0|[1-9]\d{0,4})$/.test(String(amount)) && Number(amount) <= hold,
        'Use a verified amount of 0–10000 millionths of a dollar.',
      )
      check(
        typeof nonce === 'string' &&
          run(
            "UPDATE usage SET cost=?,state='reconciled' WHERE id=? AND nonce=? AND (state='unknown' OR (state='held' AND ts<?))",
            Number(amount),
            id,
            nonce,
            now() - 120000,
          ).changes === 1,
        'No unresolved reservation. Wait at least two minutes after an interrupted request.',
      )
    },
    reserve(token, nonce, job) {
      check(typeof nonce === 'string' && /^[a-f0-9-]{32,64}$/.test(nonce), 'Invalid request ID.')
      return tx(() => {
        const a = user(token)
        available(0)
        const t = now()
        check(!one('SELECT 1 FROM usage WHERE id=? AND nonce=?', a.id, nonce), 'Request already used.')
        check(balance(a).remaining >= hold, 'You don’t have enough credit left. Ask for more in Credits.')
        const spent = one('SELECT coalesce(sum(cost),0) n FROM usage WHERE ts>?', t - day).n
        check(spent + hold <= dailyCap, 'The sponsor’s daily ceiling is reached. Try again later.')
        const failures = one(
          "SELECT count(*) n, sum(id=?) mine FROM usage WHERE ts>? AND (state='unknown' OR (state='held' AND ts<?))",
          a.id,
          t - 3600000,
          t - 90000,
        )
        check(failures.n < 10 && failures.mine < 3, 'Repeated provider failures. Try again in an hour.')
        const counts = one(
          "SELECT count(*) n, sum(id=?) mine, sum(id=? AND ts>?) minute, sum(ts>?) burst, sum(state='held' AND ts>?) busy, sum(id=? AND state='held' AND ts>?) active FROM usage WHERE ts>?",
          a.id,
          a.id,
          t - 60000,
          t - 60000,
          t - 90000,
          a.id,
          t - 90000,
          t - day,
        )
        check(
          counts.n < 2000 &&
            counts.mine < 100 &&
            counts.minute < 5 &&
            counts.burst < 40 &&
            counts.busy < 8 &&
            !counts.active,
          'Another checklist is in progress, or a limit was reached. Try again later.',
        )
        check(
          !one("SELECT 1 FROM usage WHERE id=? AND job=? AND ts>? AND state!='unused'", a.id, job, t - 60000),
          'Wait a minute before trying this job again.',
        )
        run("INSERT INTO usage VALUES (?,?,?,?,?,'held')", a.id, nonce, job, t, hold)
        return { id: a.id, nonce }
      })
    },
    settle({ id, nonce }, amount) {
      // Unknown outcomes retain the full reservation, even across restarts.
      const valid = Number.isSafeInteger(amount) && amount >= 0
      const state = !valid ? 'unknown' : amount > hold ? 'overrun' : amount ? 'charged' : 'unused'
      check(
        run(
          "UPDATE usage SET cost=?,state=? WHERE id=? AND nonce=? AND state='held'",
          valid ? amount : hold,
          state,
          id,
          nonce,
        ).changes === 1,
        'Already settled.',
      )
      check(state !== 'overrun', 'This cost more than expected, so credits are paused.')
    },
  }
}
