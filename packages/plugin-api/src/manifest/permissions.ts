// Permission strings a manifest may ask for.

export const simplePermissions = ['notifications', 'clipboard.read', 'clipboard.write'] as const

// Named in the API notes but not implemented. Asking for one is an error until
// a version of the API provides it.
export const reservedPermissions = [
  'fs',
  'media.nowPlaying',
  'system.wallpaper',
  'audio.play',
] as const

const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
const hostPattern = new RegExp(`^${label}(?:\\.${label})*$`)

// A lowercase host name or IPv4 address with an optional port, as it appears
// in `URL.host`: "api.example.com", "localhost:11434", "127.0.0.1:8080". No
// scheme, path, wildcard or IPv6. The broker compares it with the request's
// `URL.host`, so a host without a port only allows the default ports.
export function isValidHost(text: string): boolean {
  const match = /^([^:]+)(?::(\d{1,5}))?$/.exec(text)
  if (!match) return false
  const [, host = '', port] = match
  if (port !== undefined && (/^0/.test(port) || Number(port) > 65535)) return false
  if (host.length > 253 || !hostPattern.test(host)) return false
  const labels = host.split('.')
  // All digits: it must be a proper IPv4 address, not a host name.
  if (/^\d+$/.test(labels[labels.length - 1] ?? '')) {
    return (
      labels.length === 4 &&
      labels.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
    )
  }
  return true
}

export type PermissionProblem = 'permission.unknown' | 'permission.notAvailable' | 'permission.host'

export function checkPermission(permission: string): PermissionProblem | null {
  if ((simplePermissions as readonly string[]).includes(permission)) return null
  if ((reservedPermissions as readonly string[]).includes(permission)) {
    return 'permission.notAvailable'
  }
  if (permission.startsWith('network:')) {
    return isValidHost(permission.slice('network:'.length)) ? null : 'permission.host'
  }
  return 'permission.unknown'
}
