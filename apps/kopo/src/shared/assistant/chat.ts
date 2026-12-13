// Shared between the main process, the chat preload and the chat renderer,
// and the Hub's AI page.

import type { Locale } from '../i18n'
import type {
  AssistantChange,
  AssistantChangeResult,
  AssistantSettings,
  PresetId,
} from './settings'

// One line of a conversation. `kopo` is the assistant.
export interface ChatMessage {
  role: 'user' | 'kopo'
  text: string
  // Milliseconds since 1970.
  at: number
  // The reply stopped before its end (the user stopped it, or an error).
  cut?: boolean
}

// Why a reply failed, in words the chat can explain.
//   noKey         no key saved for this provider
//   invalidKey    the provider refused the key
//   quota         out of credit or too many requests
//   network       no connection, or the server cannot be reached
//   model         the provider does not know the model
//   server        the provider failed or is overloaded
//   blocked       a request to another address was stopped
//   noSecureStorage  the key cannot be read on this computer
//   unknown       anything else
export type AssistantErrorKind =
  | 'noKey'
  | 'invalidKey'
  | 'quota'
  | 'network'
  | 'model'
  | 'server'
  | 'blocked'
  | 'noSecureStorage'
  | 'unknown'

export interface AssistantError {
  kind: AssistantErrorKind
  // The provider's own message, when there is one (shown small, as is).
  detail?: string
}

export type ChatSetupProblem = 'noBaseUrl' | 'noModel' | 'noKey'

export interface ChatState {
  locale: Locale
  messages: ChatMessage[]
  // Kopo is writing the last message, or thinking before it.
  replying: boolean
  // What Kopo has written of its reply so far, while `replying`.
  pending: string
  // Shown under the conversation until the next message.
  error?: AssistantError
  // Something is missing in the Hub before Kopo can talk.
  setup?: ChatSetupProblem
  // Where requests go and the model, for the error texts.
  host: string
  model: string
}

export const chatChannels = {
  // Chat to main (invoke): the ChatState.
  getState: 'chat:get-state',
  // Chat to main: send a message.
  send: 'chat:send',
  // Chat to main: stop the reply being written.
  stop: 'chat:stop',
  // Chat to main: start a new conversation.
  newConversation: 'chat:new',
  // Chat to main: open the Hub on the AI page.
  openSettings: 'chat:open-settings',
  // Chat to main: close the chat (Escape).
  close: 'chat:close',
  // Main to chat: the whole state changed.
  state: 'chat:state',
  // Main to chat: more text for the reply being written.
  delta: 'chat:delta',
} as const

// What the chat preload exposes as `window.kopoChat`.
export interface ChatBridge {
  getState(): Promise<ChatState>
  send(text: string): void
  stop(): void
  newConversation(): void
  openSettings(): void
  close(): void
  onState(handler: (state: ChatState) => void): void
  onDelta(handler: (text: string) => void): void
}

// Longest message the user can send.
export const maxUserMessage = 4000

// The Hub's AI page.

export interface HubAssistant {
  settings: AssistantSettings
  // A key is saved for each preset (never the key itself).
  keys: Record<PresetId, boolean>
  // False when the system cannot encrypt, so no key can be saved.
  secureStorage: boolean
  conversations: number
}

export type AssistantCommand =
  | { type: 'change'; change: AssistantChange }
  // Saves the key of the current preset, or forgets it when `value` is null.
  | { type: 'key'; value: string | null }
  | { type: 'test' }
  | { type: 'clearConversations' }

export type TestResult =
  { ok: true; modelFound: boolean | null } | { ok: false; error: AssistantError }

export type AssistantCommandResult =
  | { ok: true; test?: TestResult }
  | {
      ok: false
      reason:
        | Extract<AssistantChangeResult, { ok: false }>['reason']
        | 'badKey'
        | 'noSecureStorage'
        | 'failed'
    }
