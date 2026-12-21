import { openLedger } from './server.mjs'
import { CreditError } from './ledger.mjs'
process.umask(0o077)
const [op, id, amount, ...extra] = process.argv.slice(2)
const db = openLedger()
try {
  if (extra.length || (amount && op !== 'approve')) throw new CreditError('Unexpected arguments.')
  switch (op) {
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
        'Use invite|reissue|revoke USER_ID, list, approve REQUEST_NUMBER DOLLARS or deny REQUEST_NUMBER.',
      )
  }
} catch (e) {
  console.error(e instanceof CreditError ? e.message : 'Could not update ledger.')
  process.exitCode = 1
} finally {
  db.close()
}
