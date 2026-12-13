import { describe, expect, it } from 'vitest'
import {
  captureShortcut,
  changeSetting,
  defaultSettings,
  loadSettings,
  migrateSettings,
  normalizeShortcut,
  settingsSchemaVersion,
  toFile,
  type KeyPress,
} from '.'

describe('migrateSettings', () => {
  it('keeps a current file as it is', () => {
    const file = toFile(defaultSettings)
    expect(migrateSettings(file)).toEqual({ ok: true, value: file })
  })

  it('runs each migration in order up to the target', () => {
    const steps = {
      1: (v: Record<string, unknown>) => ({ ...v, a: 1 }),
      2: (v: Record<string, unknown>) => ({ ...v, b: Number(v['a']) + 1 }),
    }
    expect(migrateSettings({ schemaVersion: 1 }, 3, steps)).toEqual({
      ok: true,
      value: { schemaVersion: 3, a: 1, b: 2 },
    })
    expect(migrateSettings({ schemaVersion: 2, a: 5 }, 3, steps)).toEqual({
      ok: true,
      value: { schemaVersion: 3, a: 5, b: 6 },
    })
  })

  it('fails when a migration is missing', () => {
    expect(migrateSettings({ schemaVersion: 1 }, 2, {})).toEqual({ ok: false, reason: 'invalid' })
  })

  it('tells a newer file apart from a broken one', () => {
    expect(migrateSettings({ schemaVersion: settingsSchemaVersion + 1 })).toEqual({
      ok: false,
      reason: 'newer',
    })
    for (const raw of [null, 3, 'x', [], {}, { schemaVersion: '1' }, { schemaVersion: 0 }]) {
      expect(migrateSettings(raw)).toEqual({ ok: false, reason: 'invalid' })
    }
  })
})

describe('loadSettings', () => {
  it('uses the defaults when there is no file', () => {
    expect(loadSettings(undefined)).toEqual({
      settings: defaultSettings,
      problem: 'missing',
      fixedKeys: [],
    })
  })

  it('uses the defaults for a broken, unknown or newer file', () => {
    expect(loadSettings(undefined, true).problem).toBe('broken')
    expect(loadSettings({ language: 'fr' }).problem).toBe('broken')
    expect(loadSettings([1, 2]).problem).toBe('broken')
    const newer = loadSettings({ schemaVersion: 99, language: 'fr' })
    expect(newer.problem).toBe('newer')
    expect(newer.settings).toEqual(defaultSettings)
  })

  it('reads a good file', () => {
    const settings = { ...defaultSettings, language: 'fr', skin: 'kopo.liquid', walks: false }
    const loaded = loadSettings({ schemaVersion: 1, ...settings })
    expect(loaded.settings).toEqual(settings)
    expect(loaded.problem).toBeUndefined()
  })

  it('fills in missing values without calling it a problem', () => {
    const loaded = loadSettings({ schemaVersion: 1, size: 'large' })
    expect(loaded.settings).toEqual({ ...defaultSettings, size: 'large' })
    expect(loaded.problem).toBeUndefined()
  })

  it('replaces wrong values one by one and drops unknown fields', () => {
    const loaded = loadSettings({
      schemaVersion: 1,
      language: 'de',
      launchAtStartup: 'yes',
      menuShortcut: 'Ctrl+Nope',
      skin: 'kopo.liquid',
      extra: true,
    })
    expect(loaded.problem).toBe('fixed')
    expect(loaded.fixedKeys).toEqual(['language', 'launchAtStartup', 'menuShortcut'])
    expect(loaded.settings).toEqual({ ...defaultSettings, skin: 'kopo.liquid' })
    expect(loaded.settings).not.toHaveProperty('extra')

    expect(loadSettings({ schemaVersion: 1, extra: 1 }).problem).toBe('fixed')
  })

  it('stores shortcuts in their canonical form', () => {
    const loaded = loadSettings({ schemaVersion: 1, menuShortcut: 'shift+control+k' })
    expect(loaded.settings.menuShortcut).toBe('Ctrl+Shift+K')
  })
})

describe('changeSetting', () => {
  it('applies an allowed value', () => {
    const result = changeSetting(defaultSettings, 'language', 'fr')
    expect(result).toEqual({ ok: true, settings: { ...defaultSettings, language: 'fr' } })
  })

  it('refuses unknown keys and wrong values', () => {
    for (const [key, value] of [
      ['nope', true],
      ['__proto__', {}],
      ['schemaVersion', 2],
      ['language', 'de'],
      ['walks', 1],
      ['skin', 'evil.skin'],
      ['size', 'huge'],
      ['menuCloseMode', 'never'],
      ['menuShortcut', 'K'],
      ['menuShortcut', 'x'.repeat(100)],
      ['hubShortcut', 42],
    ] as const) {
      expect(changeSetting(defaultSettings, key, value)).toEqual({ ok: false, reason: 'invalid' })
    }
  })

  it('does not let the menu and the Hub share a shortcut', () => {
    expect(changeSetting(defaultSettings, 'hubShortcut', 'alt+space')).toEqual({
      ok: false,
      reason: 'sameShortcut',
    })
    const off = changeSetting({ ...defaultSettings, hubShortcut: '' }, 'menuShortcut', '')
    expect(off.ok).toBe(true)
  })

  it('keeps the chat shortcut apart from the other two', () => {
    expect(defaultSettings.chatShortcut).toBe('Alt+Shift+Space')
    expect(changeSetting(defaultSettings, 'chatShortcut', 'Alt+Shift+K')).toEqual({
      ok: false,
      reason: 'sameShortcut',
    })
    const none = { ...defaultSettings, menuShortcut: '', hubShortcut: '' }
    expect(changeSetting(none, 'chatShortcut', '').ok).toBe(true)
  })
})

describe('normalizeShortcut', () => {
  it('puts modifiers in order and names keys one way', () => {
    expect(normalizeShortcut('alt+space')).toBe('Alt+Space')
    expect(normalizeShortcut('Shift + Control + a')).toBe('Ctrl+Shift+A')
    expect(normalizeShortcut('Meta+Option+F5')).toBe('Alt+Super+F5')
    expect(normalizeShortcut('ctrl+pageup')).toBe('Ctrl+PageUp')
  })

  it('takes an empty string as no shortcut', () => {
    expect(normalizeShortcut('')).toBe('')
    expect(normalizeShortcut('  ')).toBe('')
  })

  it('allows an F-key alone, nothing else alone', () => {
    expect(normalizeShortcut('F9')).toBe('F9')
    expect(normalizeShortcut('K')).toBeUndefined()
    expect(normalizeShortcut('Space')).toBeUndefined()
  })

  it('refuses unknown keys, repeats and modifiers alone', () => {
    for (const text of ['Ctrl+', 'Ctrl+Alt', 'Ctrl+Ctrl+K', 'Ctrl+K+L', 'Ctrl+Plus', 'Ctrl+F25']) {
      expect(normalizeShortcut(text)).toBeUndefined()
    }
  })
})

describe('captureShortcut', () => {
  const press = (over: Partial<KeyPress>): KeyPress => ({
    key: '',
    code: '',
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...over,
  })

  it('waits while only modifiers are down', () => {
    expect(captureShortcut(press({ key: 'Alt', code: 'AltLeft', altKey: true }))).toEqual({
      kind: 'waiting',
    })
  })

  it('cancels on Escape alone', () => {
    expect(captureShortcut(press({ key: 'Escape', code: 'Escape' }))).toEqual({ kind: 'cancel' })
  })

  it('builds the shortcut from the modifiers and the key', () => {
    expect(captureShortcut(press({ key: ' ', code: 'Space', altKey: true }))).toEqual({
      kind: 'shortcut',
      value: 'Alt+Space',
    })
    expect(
      captureShortcut(press({ key: 'K', code: 'KeyK', altKey: true, shiftKey: true })),
    ).toEqual({ kind: 'shortcut', value: 'Alt+Shift+K' })
  })

  it('follows the layout for letters and the position for digits', () => {
    // AZERTY: the key marked A sits where QWERTY has Q.
    expect(captureShortcut(press({ key: 'a', code: 'KeyQ', ctrlKey: true }))).toEqual({
      kind: 'shortcut',
      value: 'Ctrl+A',
    })
    // AZERTY digit row without Shift gives "&".
    expect(captureShortcut(press({ key: '&', code: 'Digit1', ctrlKey: true }))).toEqual({
      kind: 'shortcut',
      value: 'Ctrl+1',
    })
    // A dead letter from AltGr falls back to the key position.
    expect(captureShortcut(press({ key: '€', code: 'KeyE', ctrlKey: true, altKey: true }))).toEqual(
      { kind: 'shortcut', value: 'Ctrl+Alt+E' },
    )
  })

  it('asks for a modifier, except for F-keys', () => {
    expect(captureShortcut(press({ key: 'k', code: 'KeyK' }))).toEqual({ kind: 'needsModifier' })
    expect(captureShortcut(press({ key: 'F8', code: 'F8' }))).toEqual({
      kind: 'shortcut',
      value: 'F8',
    })
  })

  it('refuses keys it cannot name', () => {
    expect(captureShortcut(press({ key: ';', code: 'Semicolon', ctrlKey: true }))).toEqual({
      kind: 'unsupported',
    })
  })
})
