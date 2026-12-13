// Kopo's assistant: a core module, off until the user picks a provider and
// gives a key in the Hub. It keeps its settings and conversations in
// userData/assistant, the key in secrets.json (safeStorage), and talks only
// to the configured origin, through its own guarded session.
//
// Voice, hearing, sight and tools come later (5.4b to 5.4e); the reply loop
// below is where tool calls will go.

import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import {
  chatChannels,
  maxUserMessage,
  type AssistantCommandResult,
  type AssistantError,
  type ChatState,
  type HubAssistant,
} from '../../shared/assistant/chat'
import { checkApiKey } from '../../shared/assistant/key'
import {
  allowedOrigin,
  assistantFile,
  baseUrlFor,
  changeAssistant,
  modelFor,
  parseAssistantSettings,
  presetIds,
  presets,
  readiness,
  type AssistantSettings,
  type PresetId,
} from '../../shared/assistant/settings'
import type { Size } from '../../shared/geometry'
import type { Locale } from '../../shared/i18n'
import { createJsonFile } from '../json-file'
import type { SecretStore } from '../plugins/api/secrets'
import type { PanelPlacement } from '../plugins/panel-frame'
import { chatSize, openChatWindow, type ChatWindow } from './chat-window'
import { createConversationStore } from './conversations'
import { createGuardedFetch } from './guarded-fetch'
import { turnsFor } from './history'
import { systemPrompt } from './persona'
import { providers, type ProviderConfig } from './providers'
import { streamReply, testConnection } from './stream'

// Secrets are kept by "<id>/<key>"; this id cannot be a plugin's.
const secretId = 'core:assistant'
const keyName = (preset: PresetId) => `apiKey.${preset}`

export interface AssistantOptions {
  userData: string
  secrets: SecretStore
  secureStorage(): boolean
  locale(): Locale
  // Where the chat opens: beside Kopo, like a plugin panel.
  place(size: Size): PanelPlacement
  // The chat opened or closed (Kopo stays put while it is open).
  onChatOpen(open: boolean): void
  // Kopo thinks: from a message sent to the first words of the reply.
  onThinking(thinking: boolean): void
  // Turned on or off (the arc menu entry comes and goes).
  onEnabledChange(enabled: boolean): void
  // Something the Hub's AI page shows changed.
  onChanged(): void
  openHub(): void
}

export interface Assistant {
  start(): Promise<void>
  enabled(): boolean
  // Opens the chat, or closes it when it is open.
  toggleChat(): void
  closeChat(): void
  hubView(): Promise<HubAssistant>
  runHubCommand(command: unknown): Promise<AssistantCommandResult>
  stop(): void
}

function hostOf(url: string | undefined): string {
  return url ? new URL(url).host : ''
}

function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function createAssistant(options: AssistantOptions): Assistant {
  const dir = join(options.userData, 'assistant')
  const settingsFile = createJsonFile(join(dir, 'settings.json'))
  const conversations = createConversationStore(createJsonFile(join(dir, 'conversations.json')))
  let settings: AssistantSettings = parseAssistantSettings(undefined)
  // Connection tests run while the user sets things up, even before turning
  // the assistant on: a test is the user's own explicit action.
  let testing = 0
  const guardedFetch = createGuardedFetch(() =>
    settings.enabled || testing > 0 ? allowedOrigin(settings) : undefined,
  )

  let chat: ChatWindow | undefined
  let replying: AbortController | undefined
  let pending = ''
  let error: AssistantError | undefined

  const fromChat = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    chat !== undefined && !chat.window.isDestroyed() && event.sender === chat.window.webContents

  async function hasKey(preset = settings.preset): Promise<boolean> {
    return options.secrets.has(secretId, keyName(preset))
  }

  async function chatState(): Promise<ChatState> {
    const problem = readiness(settings, await hasKey())
    return {
      locale: options.locale(),
      messages: await conversations.current(),
      replying: replying !== undefined,
      pending,
      error,
      setup: problem === 'off' ? undefined : problem,
      host: hostOf(baseUrlFor(settings)),
      model: modelFor(settings),
    }
  }

  async function pushState(): Promise<void> {
    if (!chat || chat.window.isDestroyed()) return
    const state = await chatState()
    if (chat && !chat.window.isDestroyed()) chat.window.webContents.send(chatChannels.state, state)
  }

  function sendDelta(text: string): void {
    if (chat && !chat.window.isDestroyed()) chat.window.webContents.send(chatChannels.delta, text)
  }

  async function providerConfig(): Promise<ProviderConfig | AssistantError> {
    const baseUrl = baseUrlFor(settings)
    if (!baseUrl) return { kind: 'unknown' }
    let apiKey: string | undefined
    try {
      apiKey = await options.secrets.get(secretId, keyName(settings.preset))
    } catch {
      return { kind: 'noSecureStorage' }
    }
    if (!apiKey) return { kind: 'noKey' }
    return { baseUrl, apiKey, model: modelFor(settings) }
  }

  async function reply(): Promise<void> {
    const controller = new AbortController()
    replying = controller
    pending = ''
    error = undefined
    options.onThinking(true)
    let thinking = true
    await pushState()
    const stopThinking = () => {
      if (!thinking) return
      thinking = false
      options.onThinking(false)
    }
    try {
      const config = await providerConfig()
      if ('kind' in config) {
        error = config
        return
      }
      const provider = providers[presets[settings.preset].kind]
      const result = await streamReply({
        fetch: guardedFetch,
        provider,
        config,
        system: systemPrompt({ locale: options.locale(), date: today() }),
        turns: turnsFor(await conversations.current()),
        signal: controller.signal,
        onText(text) {
          stopThinking()
          pending += text
          sendDelta(text)
        },
      })
      const text = pending.trim()
      if (text) {
        await conversations.append({
          role: 'kopo',
          text,
          at: Date.now(),
          ...(result.ok ? (result.cut ? { cut: true } : {}) : { cut: true }),
        })
      }
      if (!result.ok && !result.stopped) error = result.error
    } catch (failure) {
      console.error('The assistant failed:', failure)
      error = { kind: 'unknown' }
    } finally {
      stopThinking()
      if (replying === controller) replying = undefined
      pending = ''
      await pushState()
      options.onChanged()
    }
  }

  async function send(raw: unknown): Promise<void> {
    if (typeof raw !== 'string' || replying) return
    const text = raw.trim().slice(0, maxUserMessage)
    if (!text || readiness(settings, await hasKey())) {
      await pushState()
      return
    }
    await conversations.append({ role: 'user', text, at: Date.now() })
    error = undefined
    await pushState()
    await reply()
  }

  function closeChat(): void {
    chat?.close()
  }

  ipcMain.handle(chatChannels.getState, async (event) => {
    if (!fromChat(event)) throw new Error('Not the chat')
    return chatState()
  })
  ipcMain.on(chatChannels.send, (event, text: unknown) => {
    if (fromChat(event)) void send(text)
  })
  ipcMain.on(chatChannels.stop, (event) => {
    if (fromChat(event)) replying?.abort()
  })
  ipcMain.on(chatChannels.newConversation, (event) => {
    if (!fromChat(event)) return
    replying?.abort()
    error = undefined
    void conversations.startNew().then(pushState)
  })
  ipcMain.on(chatChannels.openSettings, (event) => {
    if (fromChat(event)) options.openHub()
  })
  ipcMain.on(chatChannels.close, (event) => {
    if (fromChat(event)) closeChat()
  })

  async function save(next: AssistantSettings): Promise<void> {
    await settingsFile.write(assistantFile(next))
    const wasEnabled = settings.enabled
    settings = next
    if (wasEnabled !== next.enabled) {
      if (!next.enabled) {
        replying?.abort()
        closeChat()
      }
      options.onEnabledChange(next.enabled)
    }
    await pushState()
    options.onChanged()
  }

  return {
    async start() {
      settings = parseAssistantSettings(await settingsFile.read())
      if (settings.enabled) options.onEnabledChange(true)
    },
    enabled: () => settings.enabled,
    toggleChat() {
      if (!settings.enabled) return
      if (chat) {
        closeChat()
        return
      }
      chat = openChatWindow(options.place(chatSize), () => {
        chat = undefined
        options.onChatOpen(false)
      })
      options.onChatOpen(true)
    },
    closeChat,
    async hubView() {
      const keys = {} as Record<PresetId, boolean>
      for (const preset of presetIds) keys[preset] = await hasKey(preset)
      return {
        settings,
        keys,
        secureStorage: options.secureStorage(),
        conversations: await conversations.count(),
      }
    },
    async runHubCommand(command) {
      if (typeof command !== 'object' || command === null) return { ok: false, reason: 'invalid' }
      const value = command as Record<string, unknown>
      try {
        switch (value['type']) {
          case 'change': {
            const result = changeAssistant(settings, value['change'])
            if (!result.ok) return result
            await save(result.settings)
            return { ok: true }
          }
          case 'key': {
            const name = keyName(settings.preset)
            if (value['value'] === null) {
              await options.secrets.remove(secretId, name)
            } else {
              const key = checkApiKey(value['value'])
              if (!key) return { ok: false, reason: 'badKey' }
              if (!options.secureStorage()) return { ok: false, reason: 'noSecureStorage' }
              await options.secrets.set(secretId, name, key)
            }
            await pushState()
            options.onChanged()
            return { ok: true }
          }
          case 'test': {
            const config = await providerConfig()
            if ('kind' in config) return { ok: true, test: { ok: false, error: config } }
            const provider = providers[presets[settings.preset].kind]
            testing++
            try {
              return { ok: true, test: await testConnection(guardedFetch, provider, config) }
            } finally {
              testing--
            }
          }
          case 'clearConversations':
            replying?.abort()
            await conversations.clear()
            await pushState()
            options.onChanged()
            return { ok: true }
        }
      } catch (failure) {
        console.error('Assistant command failed:', failure)
        return { ok: false, reason: 'failed' }
      }
      return { ok: false, reason: 'invalid' }
    },
    stop() {
      replying?.abort()
      closeChat()
      for (const channel of [
        chatChannels.send,
        chatChannels.stop,
        chatChannels.newConversation,
        chatChannels.openSettings,
        chatChannels.close,
      ]) {
        ipcMain.removeAllListeners(channel)
      }
      ipcMain.removeHandler(chatChannels.getState)
    },
  }
}
