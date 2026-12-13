// API keys as the user pastes them. Only the shape is checked: printable
// characters with no spaces, so the key can go in an HTTP header as it is.

export function checkApiKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const key = value.trim()
  if (key.length < 8 || key.length > 512) return undefined
  return /^[\x21-\x7e]+$/.test(key) ? key : undefined
}
