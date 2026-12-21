import { openLedger } from './server.mjs'
import { CreditError } from './ledger.mjs'
process.umask(0o077)
const [op, id, amount, ...extra] = process.argv.slice(2)
const db = openLedger()
try {
  if (op === 'reconcile' ? extra.length !== 1 : extra.length || (amount && op !== 'approve'))
    throw new CreditError('Unexpected arguments.')
  switch (op) {
    case 'pause':
      db.pause(true)
      break
    case 'resume':
      db.pause(false)
      break
    case 'reconcile':
      db.reconcile(id, amount, extra[0])
      break
    case 'invite':
    case 'reissue':
      console.log(db.invite(id, op === 'reissue'))
      break
    case 'revoke':
      db.revoke(id)
      break
    case 'list':
      console.log(JSON.stringify(db.list(), null, 2))
      break
    case 'approve':
      db.decide(id, amount)
      break
    case 'deny':
      db.decide(id, null)
      break
    default:
      throw new CreditError(
        'Use pause, resume, invite|reissue|revoke USER_ID, list, approve REQUEST_NUMBER DOLLARS deny REQUEST_NUMBER or reconcile USER_ID NONCE MICRODOLLARS.',
      )
  }
} catch (e) {
  console.error(e instanceof CreditError ? e.message : 'Could not update ledger.')
  process.exitCode = 1
} finally {
  db.close()
}
