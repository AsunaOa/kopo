// Global shortcuts as Electron accelerators ("Alt+Space"), in one canonical
// form: modifiers in the order Ctrl, Alt, Shift, Super, then one key. Used to
// check what the Hub sends and to turn a key press in the Hub into a shortcut.

const modifierOrder = ['Ctrl', 'Alt', 'Shift', 'Super'] as const
type Modifier = (typeof modifierOrder)[number]

const modifierAliases: Record<string, Modifier> = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
  super: 'Super',
  meta: 'Super',
}

const namedKeys = [
  'Space',
  'Up',
  'Down',
  'Left',
  'Right',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  'Delete',
  'Backspace',
]

// Canonical key name by lower case name, letters, digits, F-keys and the named keys.
const keyNames = new Map<string, string>()
for (const key of namedKeys) keyNames.set(key.toLowerCase(), key)
for (let code = 65; code <= 90; code++) {
  const letter = String.fromCharCode(code)
  keyNames.set(letter.toLowerCase(), letter)
}
for (let digit = 0; digit <= 9; digit++) keyNames.set(String(digit), String(digit))
for (let n = 1; n <= 24; n++) keyNames.set(`f${n}`, `F${n}`)

const isFunctionKey = (key: string): boolean => /^F\d+$/.test(key)

// The canonical form of `text`, '' for no shortcut, or undefined when it is
// not a shortcut Kopo accepts: one key from the list above, and at least one
// modifier unless the key is an F-key.
export function normalizeShortcut(text: string): string | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return ''
  const parts = trimmed.split('+').map((part) => part.trim().toLowerCase())
  const modifiers = new Set<Modifier>()
  let key: string | undefined
  for (const part of parts) {
    const modifier = modifierAliases[part]
    if (modifier) {
      if (modifiers.has(modifier)) return undefined
      modifiers.add(modifier)
      continue
    }
    const name = keyNames.get(part)
    if (!name || key) return undefined
    key = name
  }
  if (!key) return undefined
  if (modifiers.size === 0 && !isFunctionKey(key)) return undefined
  return [...modifierOrder.filter((m) => modifiers.has(m)), key].join('+')
}

// The parts of a KeyboardEvent this needs.
export interface KeyPress {
  key: string
  code: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

export type CaptureResult =
  // Only modifiers so far: keep waiting.
  | { kind: 'waiting' }
  // Escape alone: stop without changing anything.
  | { kind: 'cancel' }
  | { kind: 'shortcut'; value: string }
  | { kind: 'needsModifier' }
  | { kind: 'unsupported' }

const modifierKeys = new Set(['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'OS'])

const keysByCode: Record<string, string> = {
  Space: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
  Backspace: 'Backspace',
}

// The key name for a press. Letters follow the keyboard layout (on AZERTY
// the key marked A gives A, like Windows does), digits and other keys
// follow their position.
function keyName({ key, code }: KeyPress): string | undefined {
  if (/^[a-z]$/i.test(key)) return key.toUpperCase()
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)
  if (digit) return digit[1]
  if (/^F\d{1,2}$/.test(code)) return keyNames.get(code.toLowerCase())
  const named = keysByCode[code]
  if (named) return named
  const letter = /^Key([A-Z])$/.exec(code)
  return letter?.[1]
}

// Turns a key press in the Hub into a shortcut.
export function captureShortcut(press: KeyPress): CaptureResult {
  if (modifierKeys.has(press.key)) return { kind: 'waiting' }
  const noModifier = !press.ctrlKey && !press.altKey && !press.shiftKey && !press.metaKey
  if (press.key === 'Escape' && noModifier) return { kind: 'cancel' }
  const key = keyName(press)
  if (!key) return { kind: 'unsupported' }
  const parts: string[] = []
  if (press.ctrlKey) parts.push('Ctrl')
  if (press.altKey) parts.push('Alt')
  if (press.shiftKey) parts.push('Shift')
  if (press.metaKey) parts.push('Super')
  parts.push(key)
  const value = normalizeShortcut(parts.join('+'))
  if (value === undefined || value === '') {
    return noModifier ? { kind: 'needsModifier' } : { kind: 'unsupported' }
  }
  return { kind: 'shortcut', value }
}

// For display: "Alt + Space".
export function shortcutLabel(value: string): string {
  return value.split('+').join(' + ')
}
