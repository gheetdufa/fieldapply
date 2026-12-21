import { chmodSync, chownSync, lstatSync, mkdirSync } from 'node:fs'

// Hosted mode exists only in the owner-service container. Local development
// binds loopback and uses a separate ledger by default.
export function settings(env) {
  if (env.FIELDAPPLY_HOSTED !== 'railway') return { host: '127.0.0.1', port: 4250 }
  if (env.RAILWAY_VOLUME_MOUNT_PATH !== '/data')
    throw Error('Mount one persistent Railway volume at /data before starting the sponsor service.')
  if (!/^[1-9]\d{0,4}$/.test(env.PORT) || Number(env.PORT) > 65535) throw Error('Invalid hosting port.')
  return { host: '0.0.0.0', port: Number(env.PORT), dir: '/data/fieldapply' }
}

export function prepareDirectory(dir) {
  if (!dir) return
  const mount = lstatSync('/data')
  if (!mount.isDirectory()) throw Error('Credit volume unavailable.')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid ledger directory.')
  if (process.getuid() === 0) {
    // Railway mounts volumes as root. The official node image defines uid/gid 1000.
    chownSync(dir, 1000, 1000)
    process.setgroups([])
    process.setgid(1000)
    process.setuid(1000)
  }
  chmodSync(dir, 0o700)
}
