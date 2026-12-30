// Kopo's own settings, kept in userData/settings.json. Shared by the main
// process (which owns the file) and the Hub (which shows them).

export const settingsSchemaVersion = 1

export const languages = ['system', 'en', 'fr'] as const
export type LanguageSetting = (typeof languages)[number]

export const closeModes = ['auto', 'sticky'] as const
export type CloseModeSetting = (typeof closeModes)[number]

// Built-in skins only for now. Skin plugins need their own design first.
export const skinIds = ['kopo.pixel', 'kopo.liquid', 'kopo.default'] as const
export type SkinSetting = (typeof skinIds)[number]

export const kopoSizes = ['small', 'normal', 'large'] as const
export type KopoSizeSetting = (typeof kopoSizes)[number]

// How much each size scales the skin.
export const kopoScales: Record<KopoSizeSetting, number> = {
  small: 0.75,
  normal: 1,
  large: 1.5,
}

export interface AppSettings {
  language: LanguageSetting
  launchAtStartup: boolean
  // Electron accelerators, such as "Alt+Space". An empty string means no shortcut.
  menuShortcut: string
  hubShortcut: string
  // Opens the chat with Kopo, while the assistant is on.
  chatShortcut: string
  // Talks to Kopo: held, or pressed to start and again to send.
  listenShortcut: string
  menuCloseMode: CloseModeSetting
  // Key and mouse presses through the optional global hook. Off means no hook at all.
  keyboardActivity: boolean
  skin: SkinSetting
  size: KopoSizeSetting
  // Off: Kopo stays where it is instead of walking around on its own.
  walks: boolean
}

export type SettingKey = keyof AppSettings

// What the file holds.
export interface SettingsFile extends AppSettings {
  schemaVersion: number
}

export const defaultSettings: Readonly<AppSettings> = {
  language: 'system',
  launchAtStartup: false,
  menuShortcut: 'Alt+Space',
  hubShortcut: 'Alt+Shift+K',
  chatShortcut: 'Alt+Shift+Space',
  listenShortcut: 'Alt+Shift+L',
  menuCloseMode: 'auto',
  keyboardActivity: true,
  skin: 'kopo.pixel',
  size: 'normal',
  walks: true,
}

export const settingKeys = Object.keys(defaultSettings) as SettingKey[]

export function toFile(settings: AppSettings): SettingsFile {
  return { schemaVersion: settingsSchemaVersion, ...settings }
}
