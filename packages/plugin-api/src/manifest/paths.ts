// File paths in a manifest (main, icons, panels) must point inside the plugin
// folder. They are relative, use "/" between folders and never go up. The
// characters \ : % ? # are refused outright: they are how drive letters,
// URLs, Windows separators and percent-encoded ".." would sneak in.

export type PathProblem = 'path.absolute' | 'path.url' | 'path.parent' | 'path.invalid'

export function checkRelativePath(path: string): PathProblem | null {
  // A single letter before ":" is a Windows drive, anything longer a scheme.
  if (path.startsWith('/') || path.startsWith('\\') || /^[a-z]:/i.test(path)) {
    return 'path.absolute'
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return 'path.url'
  // eslint-disable-next-line no-control-regex
  if (/[\\:%?#\u0000-\u001f\u007f]/.test(path)) return 'path.invalid'
  const segments = path.split('/')
  if (segments.includes('..')) return 'path.parent'
  if (segments.some((segment) => segment === '')) return 'path.invalid'
  return null
}
