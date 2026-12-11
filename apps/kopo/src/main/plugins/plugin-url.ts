// kopo-plugin://<id>/<path> URLs. Each plugin's session serves only its own
// folder, and only through this module's checks.

import { isAbsolute, join, relative } from 'node:path'

export const pluginScheme = 'kopo-plugin'

export function pluginOrigin(id: string): string {
  return `${pluginScheme}://${id}`
}

// Separators, drive or stream colons, control characters.
// eslint-disable-next-line no-control-regex
const unsafeCharacter = /[/\\:\u0000-\u001f]/

export type PluginRequest =
  // The page the runtime loads: it only runs the plugin's main script.
  { kind: 'runtime' } | { kind: 'file'; path: string } | { kind: 'refused' }

// Maps a request URL to a file in `root`, the plugin's folder. Refuses
// anything for another plugin, and any path that could leave the folder once
// decoded: "..", encoded slashes or backslashes, drive letters, NUL.
export function resolvePluginRequest(url: string, id: string, root: string): PluginRequest {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { kind: 'refused' }
  }
  if (
    parsed.protocol !== `${pluginScheme}:` ||
    parsed.hostname !== id ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return { kind: 'refused' }
  }
  if (parsed.pathname === '/' || parsed.pathname === '') return { kind: 'runtime' }

  const segments: string[] = []
  for (const raw of parsed.pathname.slice(1).split('/')) {
    let segment: string
    try {
      segment = decodeURIComponent(raw)
    } catch {
      return { kind: 'refused' }
    }
    if (segment === '' || segment === '.' || segment === '..' || unsafeCharacter.test(segment)) {
      return { kind: 'refused' }
    }
    segments.push(segment)
  }

  const path = join(root, ...segments)
  const inside = relative(root, path)
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) return { kind: 'refused' }
  return { kind: 'file', path }
}

// Whether a request from a plugin's runtime may go out. Only the plugin's own
// files: the runtime has no network. `net.fetch` goes through the core, which
// checks the "network:<host>" permission.
export function isAllowedRequest(url: string, id: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol === `${pluginScheme}:`) return parsed.hostname === id
  // Inline data never touches the network. DevTools only exist in development.
  return (
    parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'devtools:'
  )
}

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
}

export function contentType(path: string): string {
  const dot = path.lastIndexOf('.')
  const extension = dot === -1 ? '' : path.slice(dot).toLowerCase()
  return contentTypes[extension] ?? 'application/octet-stream'
}

// Sent with every file. Scripts only from the plugin's own folder, no network,
// no plugins, no frames from elsewhere.
export const pluginCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

// The runtime page: an empty document that loads the main script as a module.
export function runtimePage(main: string): string {
  const src = main
    .split('/')
    .filter((segment) => segment !== '.')
    .map(encodeURIComponent)
    .join('/')
  return `<!doctype html><html><head><meta charset="utf-8"><script type="module" src="/${src}"></script></head><body></body></html>`
}
