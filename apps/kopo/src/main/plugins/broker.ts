// The permission broker: decides whether a plugin may make a call before the
// core runs it. It only looks at the method, the arguments and the
// permissions the plugin holds; who is calling is settled before (from the
// IPC sender, never from anything the plugin sends).

import type { CallError, PluginMethod } from '../../shared/plugin-calls'

export type Requirement = { ok: true; permission: string | null } | { ok: false; error: CallError }

// The permission a call needs, or null when it needs none.
export function requiredPermission(method: PluginMethod, args: readonly unknown[]): Requirement {
  switch (method) {
    case 'notifications.show':
      return { ok: true, permission: 'notifications' }
    case 'clipboard.readText':
    case 'clipboard.watch':
      return { ok: true, permission: 'clipboard.read' }
    case 'clipboard.writeText':
      return { ok: true, permission: 'clipboard.write' }
    case 'net.fetch':
      return networkPermission(args[0])
    default:
      return { ok: true, permission: null }
  }
}

function networkPermission(url: unknown): Requirement {
  if (typeof url !== 'string') {
    return { ok: false, error: { code: 'invalid', message: 'The URL must be a string.' } }
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, error: { code: 'invalid', message: `Not a valid URL: ${url}` } }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      error: { code: 'invalid', message: 'Only http and https URLs can be fetched.' },
    }
  }
  // `host` leaves out the default port, as the manifest does.
  return { ok: true, permission: `network:${parsed.host}` }
}

export type Decision = { ok: true } | { ok: false; error: CallError }

export function authorize(
  method: PluginMethod,
  args: readonly unknown[],
  granted: ReadonlySet<string>,
): Decision {
  const requirement = requiredPermission(method, args)
  if (!requirement.ok) return requirement
  const { permission } = requirement
  if (permission === null || granted.has(permission)) return { ok: true }
  return {
    ok: false,
    error: {
      code: 'permission',
      message: `This call needs the "${permission}" permission, which the plugin does not hold.`,
    },
  }
}
