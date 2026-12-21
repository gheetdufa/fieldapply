import { readFileSync, writeFileSync, rmSync, renameSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { hash } from './domain.mjs'

export function creditClient(dir, engine, base, send = fetch) {
  return async ({ id, op, jobId, code }) => {
    if (!base) return { configured: false }
    const url = new URL(base)
    if (url.origin !== base.replace(/\/$/, '') || url.protocol !== 'https:')
      throw Error('Set the sponsor’s HTTPS origin on the local server.')
    if (!id || id === 'demo' || engine.view(id).id !== id)
      throw Error('Choose a real local profile for credits.')
    const path = join(dir, 'access-' + hash([url.origin, id]))
    const connected = existsSync(path)
    const info = { configured: true, host: url.host, connected }
    if (op === 'forget') {
      rmSync(path, { force: true })
      return { ...info, connected: false }
    }
    if (op === 'balance' && !connected) return info
    const headers = { 'Content-Type': 'application/json' }
    let body = {}
    if (op === 'redeem') {
      if (!/^invite_[a-f0-9]{64}$/.test(code))
        throw Error('Use a FieldApply invite code. Never enter a provider key.')
      body = { code }
    } else {
      if (!connected) throw Error('Connect a sponsored account first.')
      headers.Authorization = 'Bearer ' + readFileSync(path, 'utf8')
      if (op === 'brief') {
        const job = await engine.action({ id, op: 'detail', jobId })
        if (!job || job.manualOnly || job.kind === 'sample') throw Error('Choose a public listing.')
        body = { job: job.id, nonce: randomUUID() }
      } else if (op !== 'request' && op !== 'balance') throw Error('Unknown credit action.')
    }
    let result, ok
    try {
      const res = await send(url.origin + '/' + op, {
        method: 'POST',
        body: JSON.stringify(body),
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(52000),
      })
      ok = res.ok
      result = await res.json()
    } catch {
      throw Error('Could not reach the sponsor. Check credit status before retrying.')
    }
    if (!ok) throw Error(String(result?.error || 'Credit service unavailable.').slice(0, 200))
    if (op === 'redeem') {
      if (!/^fa_[a-f0-9]{64}$/.test(result.token)) throw Error('Invalid access response.')
      writeFileSync(path + '.tmp', result.token, { mode: 0o600 })
      renameSync(path + '.tmp', path)
    }
    const { remaining, granted, canRequest, pending, charge, text } = result
    return { ...info, connected: true, remaining, granted, canRequest, pending, charge, text }
  }
}
