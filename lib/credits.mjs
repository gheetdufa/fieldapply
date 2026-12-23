import { newDevice, signRequest } from './device.mjs'
import { readFileSync, writeFileSync, rmSync, renameSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { hash } from './domain.mjs'

// People paste the link they were given, so a missing https:// or an extra path is fine.
// Codes and tokens never travel without TLS, so a plain http address is refused.
export function sponsorAddress(base) {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(base) ? base : 'https://' + base)
    return url.protocol === 'https:' && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}
const quick = 10000
// What to say when no usable answer came back. Only a checklist can have cost anything.
const silence = {
  balance: (host) =>
    `Can’t reach ${host} right now. You’re still connected and your credit is safe. Check your internet connection and try again.`,
  brief: (host) =>
    `No answer from ${host}. This try may have used up to $0.01. Your balance in Credits shows whether it did.`,
  redeem: (host) => `No answer from ${host}. Try the code again. If it’s refused, get a new one.`,
  request: (host) => `No answer from ${host}. Open Credits again to see whether it got your request.`,
}
export function creditClient(dir, engine, base, send = fetch) {
  return async ({ id, op, jobId, code }) => {
    if (!base) return { configured: false }
    const url = sponsorAddress(base)
    if (!url) return { configured: false, badAddress: true }
    if (!id || id === 'demo' || engine.view(id).id !== id)
      throw Error('Choose a real local profile for credits.')
    const path = join(dir, 'access-' + hash([url.origin, id]))
    const connected = existsSync(path)
    const info = { configured: true, host: url.host, connected }
    if (op === 'forget') {
      rmSync(path, { force: true })
      return { ...info, connected: false }
    }
    if (!Object.hasOwn(silence, op)) throw Error('Unknown credit action.')
    // Reading a balance and asking for a checklist both explain a lost connection themselves.
    const explains = op === 'balance' || op === 'brief'
    const ended = () => {
      if (explains) return { ...info, connected: false, expired: true }
      throw Error('This connection ended. Open Credits again to reconnect.')
    }
    const headers = { 'Content-Type': 'application/json' }
    let body = {},
      device
    if (op === 'redeem') {
      if (!/^invite_[a-f0-9]{64}$/.test(code))
        throw Error('Use a FieldApply invite code. Never enter a provider key.')
      device = newDevice()
      body = { code, publicKey: device.publicKey }
    } else {
      if (!connected) {
        if (explains) return info
        throw Error('Connect a sponsored account first.')
      }
      try {
        device = JSON.parse(readFileSync(path, 'utf8'))
        if (!device.privateKey || !/^fa_[a-f0-9]{64}$/.test(device.token)) throw Error()
      } catch {
        return ended()
      }
      headers.Authorization = 'Bearer ' + device.token
      if (op === 'brief') {
        const job = await engine.action({ id, op: 'detail', jobId })
        if (!job || ['manual', 'smartrecruiters', 'sample'].includes(job.kind))
          throw Error('AI checklists aren’t available for this job.')
        body = { job: job.id, nonce: randomUUID() }
      }
    }
    const payload = JSON.stringify(body)
    if (op !== 'redeem') Object.assign(headers, signRequest(device, '/' + op, payload))
    let result, ok
    try {
      const res = await send(url.origin + '/' + op, {
        method: 'POST',
        body: payload,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(op === 'brief' ? 52000 : quick),
      })
      ok = res.ok
      result = await res.json()
    } catch {
      throw Error(silence[op](url.host))
    }
    if (!ok) {
      const error = String(result?.error || 'The sponsor couldn’t do that. Try again later.').slice(0, 200)
      if (op !== 'redeem' && /^Access denied/.test(error)) return ended()
      // The token was accepted, so only the time in the signature can be wrong.
      if (/^Device verification failed/.test(error)) {
        if (explains) return { ...info, clock: true }
        throw Error(
          'The sponsor refused this because your computer’s clock looks wrong. Set it and try again.',
        )
      }
      throw Error(error)
    }
    if (op === 'redeem') {
      if (!/^fa_[a-f0-9]{64}$/.test(result.token)) throw Error('Invalid access response.')
      writeFileSync(path + '.tmp', JSON.stringify({ token: result.token, privateKey: device.privateKey }), {
        mode: 0o600,
      })
      renameSync(path + '.tmp', path)
    }
    const { remaining, granted, canRequest, pending, declined, nextRequest, charge, text } = result
    return {
      ...info,
      connected: true,
      remaining,
      granted,
      canRequest,
      pending,
      declined,
      nextRequest,
      charge,
      text,
    }
  }
}
