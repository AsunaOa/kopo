// The assistant's settings (userData/assistant/settings.json), shared by the
// main process, which owns the file, and the Hub, which shows them. Pure.
//
// A provider is one of three kinds of API. Mistral and Gemini are ready-made
// choices of the OpenAI-compatible kind: their address is filled in here.

export type ProviderKind = 'anthropic' | 'openai' | 'openai-compatible'

export const presetIds = ['anthropic', 'openai', 'mistral', 'gemini', 'custom'] as const
export type PresetId = (typeof presetIds)[number]

export interface Preset {
  kind: ProviderKind
  // The API's base address. The custom preset uses the user's own.
  baseUrl?: string
  defaultModel: string
  // Suggestions shown in the Hub. Any model name the provider knows works.
  models: readonly string[]
  // Where to get a key, shown as text in the Hub.
  keyPage?: string
}

export const presets: Readonly<Record<PresetId, Preset>> = {
  anthropic: {
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-opus-5-5',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    keyPage: 'platform.claude.com',
  },
  openai: {
    kind: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6.3-astra',
    models: ['gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-luna'],
    keyPage: 'platform.openai.com',
  },
  mistral: {
    kind: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-medium-latest',
    models: ['mistral-medium-latest', 'mistral-large-latest', 'mistral-small-latest'],
    keyPage: 'console.mistral.ai',
  },
  gemini: {
    kind: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
    keyPage: 'aistudio.google.com',
  },
  custom: {
    kind: 'openai-compatible',
    defaultModel: '',
    models: [],
  },
}

export const assistantSchemaVersion = 1

export interface AssistantSettings {
  // Off: nothing is ever sent, the menu entry and the shortcut do nothing.
  enabled: boolean
  preset: PresetId
  // The model chosen for each preset; missing means the preset's default.
  models: Partial<Record<PresetId, string>>
  // The address of the custom OpenAI-compatible server.
  customBaseUrl: string
  // Tools the user said Kopo may always use without asking, as
  // "<plugin id>/<tool id>". Added from the chat, removed from the Hub.
  alwaysAllow: string[]
  // Kopo babbles its replies out loud. Off until the user turns it on.
  voice: boolean
  voiceVolume: VoiceVolume
}

export const voiceVolumes = ['low', 'medium', 'high'] as const
export type VoiceVolume = (typeof voiceVolumes)[number]

export function isVoiceVolume(value: unknown): value is VoiceVolume {
  return (voiceVolumes as readonly unknown[]).includes(value)
}

export const defaultAssistantSettings: Readonly<AssistantSettings> = {
  enabled: false,
  preset: 'anthropic',
  models: {},
  customBaseUrl: '',
  alwaysAllow: [],
  voice: false,
  voiceVolume: 'medium',
}

export function isPresetId(value: unknown): value is PresetId {
  return (presetIds as readonly unknown[]).includes(value)
}

// Model names are short and plain: letters, digits and a few signs, as
// providers write them ("claude-opus-5-5", "models/gemini-3.8-flash",
// "llama3.3:70b", "org/model@v2").
export function checkModel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const model = value.trim()
  return /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/.test(model) ? model : undefined
}

const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]'])

export function isLoopbackHost(hostname: string): boolean {
  return loopbackHosts.has(hostname) || hostname.endsWith('.localhost')
}

export type BaseUrlProblem = 'invalid' | 'insecure' | 'credentials'

// The custom server's address: https, or plain http for a server on this
// computer only. No user name or password, no query or fragment. Returns the
// address without a trailing slash.
export function checkBaseUrl(
  value: unknown,
): { ok: true; url: string } | { ok: false; problem: BaseUrlProblem } {
  if (typeof value !== 'string' || value.length > 300) return { ok: false, problem: 'invalid' }
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return { ok: false, problem: 'invalid' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return { ok: false, problem: 'invalid' }
  if (url.username || url.password) return { ok: false, problem: 'credentials' }
  if (url.search || url.hash) return { ok: false, problem: 'invalid' }
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    return { ok: false, problem: 'insecure' }
  }
  return { ok: true, url: url.href.replace(/\/+$/, '') }
}

export function modelFor(settings: AssistantSettings, preset = settings.preset): string {
  return settings.models[preset] ?? presets[preset].defaultModel
}

// The base address requests go to, or undefined when the custom one is not set.
export function baseUrlFor(settings: AssistantSettings): string | undefined {
  if (settings.preset !== 'custom') return presets[settings.preset].baseUrl
  const checked = checkBaseUrl(settings.customBaseUrl)
  return checked.ok ? checked.url : undefined
}

// The only origin the assistant may talk to right now.
export function allowedOrigin(settings: AssistantSettings): string | undefined {
  const base = baseUrlFor(settings)
  return base ? new URL(base).origin : undefined
}

// What is still missing before Kopo can talk. Checked in this order.
export type ReadyProblem = 'off' | 'noBaseUrl' | 'noModel' | 'noKey'

export function readiness(settings: AssistantSettings, hasKey: boolean): ReadyProblem | undefined {
  if (!settings.enabled) return 'off'
  if (!baseUrlFor(settings)) return 'noBaseUrl'
  if (!checkModel(modelFor(settings))) return 'noModel'
  if (!hasKey) return 'noKey'
  return undefined
}

export const maxAlwaysAllow = 100

// "<plugin id>/<tool id>", as the manifest rules allow them.
export function toolKey(pluginId: string, toolId: string): string {
  return `${pluginId}/${toolId}`
}

export function isToolKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+\/[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(value) &&
    value.length <= 141
  )
}

// The settings with this tool always allowed.
export function allowAlways(settings: AssistantSettings, key: string): AssistantSettings {
  if (!isToolKey(key) || settings.alwaysAllow.includes(key)) return settings
  return { ...settings, alwaysAllow: [...settings.alwaysAllow, key].slice(-maxAlwaysAllow) }
}

// Whatever is in the file becomes usable settings. Nothing here throws.
export function parseAssistantSettings(raw: unknown): AssistantSettings {
  const settings: AssistantSettings = { ...defaultAssistantSettings, models: {}, alwaysAllow: [] }
  if (typeof raw !== 'object' || raw === null) return settings
  const value = raw as Record<string, unknown>
  if (value['schemaVersion'] !== assistantSchemaVersion) return settings
  if (typeof value['enabled'] === 'boolean') settings.enabled = value['enabled']
  if (isPresetId(value['preset'])) settings.preset = value['preset']
  const models = value['models']
  if (typeof models === 'object' && models !== null) {
    for (const [preset, model] of Object.entries(models)) {
      const checked = checkModel(model)
      if (isPresetId(preset) && checked) settings.models[preset] = checked
    }
  }
  const base = checkBaseUrl(value['customBaseUrl'])
  if (base.ok) settings.customBaseUrl = base.url
  if (typeof value['voice'] === 'boolean') settings.voice = value['voice']
  if (isVoiceVolume(value['voiceVolume'])) settings.voiceVolume = value['voiceVolume']
  const allowed = value['alwaysAllow']
  if (Array.isArray(allowed)) {
    settings.alwaysAllow = [...new Set(allowed.filter(isToolKey))].slice(-maxAlwaysAllow)
  }
  return settings
}

export function assistantFile(settings: AssistantSettings): Record<string, unknown> {
  return { schemaVersion: assistantSchemaVersion, ...settings }
}

// A change the Hub asks for. Comes from a renderer, so it is checked.
export type AssistantChange =
  | { type: 'enabled'; value: boolean }
  | { type: 'preset'; value: PresetId }
  // An empty model goes back to the preset's default.
  | { type: 'model'; value: string }
  | { type: 'baseUrl'; value: string }
  // Kopo asks again before using this tool.
  | { type: 'forgetAllow'; value: string }
  | { type: 'voice'; value: boolean }
  | { type: 'voiceVolume'; value: VoiceVolume }

export type AssistantChangeResult =
  { ok: true; settings: AssistantSettings } | { ok: false; reason: 'invalid' | BaseUrlProblem }

export function changeAssistant(
  settings: AssistantSettings,
  change: unknown,
): AssistantChangeResult {
  if (typeof change !== 'object' || change === null) return { ok: false, reason: 'invalid' }
  const { type, value } = change as Record<string, unknown>
  switch (type) {
    case 'enabled':
      if (typeof value !== 'boolean') break
      return { ok: true, settings: { ...settings, enabled: value } }
    case 'voice':
      if (typeof value !== 'boolean') break
      return { ok: true, settings: { ...settings, voice: value } }
    case 'voiceVolume':
      if (!isVoiceVolume(value)) break
      return { ok: true, settings: { ...settings, voiceVolume: value } }
    case 'preset':
      if (!isPresetId(value)) break
      return { ok: true, settings: { ...settings, preset: value } }
    case 'model': {
      if (typeof value !== 'string') break
      const models = { ...settings.models }
      if (value.trim() === '') {
        delete models[settings.preset]
        return { ok: true, settings: { ...settings, models } }
      }
      const model = checkModel(value)
      if (!model) break
      models[settings.preset] = model
      return { ok: true, settings: { ...settings, models } }
    }
    case 'baseUrl': {
      if (value === '') return { ok: true, settings: { ...settings, customBaseUrl: '' } }
      const checked = checkBaseUrl(value)
      if (!checked.ok) return { ok: false, reason: checked.problem }
      return { ok: true, settings: { ...settings, customBaseUrl: checked.url } }
    }
    case 'forgetAllow':
      if (typeof value !== 'string') break
      return {
        ok: true,
        settings: { ...settings, alwaysAllow: settings.alwaysAllow.filter((key) => key !== value) },
      }
  }
  return { ok: false, reason: 'invalid' }
}
