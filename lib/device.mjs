// All keys and signing stay in the local Node process. A captured bearer token
// alone cannot authorize a call. TLS is mandatory for invite redemption.
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  verify,
} from 'node:crypto'

export function newDevice() {
  const pair = generateKeyPairSync('ed25519')
  return {
    publicKey: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'),
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url'),
  }
}
export function deviceKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{59}$/.test(value)) return null
  try {
    const key = createPublicKey({ type: 'spki', format: 'der', key: Buffer.from(value, 'base64url') })
    if (
      key.asymmetricKeyType === 'ed25519' &&
      key.export({ type: 'spki', format: 'der' }).toString('base64url') === value
    )
      return key
  } catch {}
  return null
}
const message = (token, path, body, time, nonce) =>
  Buffer.from(JSON.stringify(['FieldApply v1', 'POST', path, body, token, time, nonce]))
export function signRequest({ privateKey, token }, path, body, now = Date.now()) {
  const key = createPrivateKey({ type: 'pkcs8', format: 'der', key: Buffer.from(privateKey, 'base64url') })
  const time = String(now),
    nonce = randomBytes(16).toString('hex')
  return {
    'x-fa-time': time,
    'x-fa-once': nonce,
    'x-fa-proof': sign(null, message(token, path, body, time, nonce), key).toString('base64url'),
  }
}
export function verifyRequest(publicKey, token, path, body, headers, now = Date.now()) {
  const time = headers['x-fa-time'],
    nonce = headers['x-fa-once'],
    proof = headers['x-fa-proof']
  if (
    !/^\d{13}$/.test(time) ||
    Math.abs(now - Number(time)) > 120000 ||
    !/^[0-9a-f]{32}$/.test(nonce) ||
    !/^[A-Za-z0-9_-]{86}$/.test(proof)
  )
    return false
  const key = deviceKey(publicKey)
  return !!key && verify(null, message(token, path, body, time, nonce), key, Buffer.from(proof, 'base64url'))
}
