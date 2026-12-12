// The shape of kopo-plugin.json once validated. Optional lists are filled in
// with empty ones, so code that reads a manifest never checks for them.

export type ActionKind = 'instant' | 'panel' | 'group'

export interface InstantAction {
  // Unique within the plugin.
  id: string
  // Shown under the icon in the arc menu.
  title: string
  // Path inside the plugin folder, .svg or .png.
  icon: string
  kind: 'instant'
}

export interface PanelAction {
  id: string
  title: string
  icon: string
  kind: 'panel'
  // Path inside the plugin folder, .html.
  panel: string
  // API 1.2. Size of the panel in CSS pixels when opened from the menu,
  // 320 x 400 when left out.
  width?: number
  height?: number
  // API 1.2. "bubble" (the default): Kopo draws the panel as one of its
  // speech bubbles. "none": no frame and no background, the page is drawn
  // straight over the desktop next to Kopo.
  frame?: 'bubble' | 'none'
}

// API 1.3. One icon in the arc menu that shows the plugin's actions listed in
// `items` as small bubbles above it when it is hovered or chosen. Those
// actions are then only in the group, not on their own in the menu.
export interface GroupAction {
  id: string
  title: string
  icon: string
  kind: 'group'
  // 2 to 4 ids of the plugin's instant or panel actions.
  items: string[]
}

export type ActionContribution = InstantAction | PanelAction | GroupAction

export type SettingType = 'boolean' | 'string' | 'number' | 'select' | 'secret'

interface SettingBase {
  // Unique within the plugin. `kopo.settings.get(key)` reads the value.
  key: string
  label: string
  description?: string
}

export interface BooleanSetting extends SettingBase {
  type: 'boolean'
  default?: boolean
}

export interface StringSetting extends SettingBase {
  type: 'string'
  default?: string
}

export interface NumberSetting extends SettingBase {
  type: 'number'
  default?: number
  min?: number
  max?: number
}

export interface SelectOption {
  value: string
  label: string
}

export interface SelectSetting extends SettingBase {
  type: 'select'
  // At least one, with distinct values.
  options: SelectOption[]
  // One of the option values.
  default?: string
}

// Stored encrypted and read with `kopo.secrets.get(key)`. It has no default.
export interface SecretSetting extends SettingBase {
  type: 'secret'
}

export type SettingContribution =
  BooleanSetting | StringSetting | NumberSetting | SelectSetting | SecretSetting

export interface Contributions {
  actions: ActionContribution[]
  settings: SettingContribution[]
  // Reserved for skin plugins. Must be empty for now.
  skins: []
}

// "onStartup" or "onAction:<action id>".
export type ActivationEvent = 'onStartup' | `onAction:${string}`

// "notifications", "clipboard.read", "clipboard.write" or "network:<host>".
export type Permission =
  'notifications' | 'clipboard.read' | 'clipboard.write' | `network:${string}`

export interface PluginManifest {
  // Reverse domain style, lowercase: "dev.example.timer".
  id: string
  name: string
  // x.y.z
  version: string
  author?: string
  description?: string
  // A semver range of the plugin API, such as "^1".
  kopoApi: string
  // Path inside the plugin folder, .js. Runs in the sandboxed runtime.
  main: string
  activation: ActivationEvent[]
  permissions: Permission[]
  contributes: Contributions
}
