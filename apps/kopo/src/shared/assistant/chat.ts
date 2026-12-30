// Shared between the main process, the chat preload and the chat renderer,
// and the Hub's AI page.

import type { Locale } from '../i18n'
import type { TalkCommand } from './listen'
import type {
  AssistantChange,
  AssistantChangeResult,
  AssistantSettings,
  PresetId,
  VoiceVolume,
} from './settings'

// What became of something Kopo did with a tool.
export type ActionOutcome = 'done' | 'declined' | 'failed'

// One line of a conversation. `kopo` is the assistant; `action` is a tool it
// used, with the tool's title as text.
export interface ChatMessage {
  role: 'user' | 'kopo' | 'action'
  text: string
  // Milliseconds since 1970.
  at: number
  // The reply stopped before its end (the user stopped it, or an error).
  cut?: boolean
  // For an action.
  outcome?: ActionOutcome
  plugin?: string
}

// Kopo asks before doing something that changes things.
export interface ChatConfirm {
  id: string
  // The tool's title and the plugin it belongs to.
  title: string
  plugin: string
  // The values it would use.
  lines: { name: string; value: string }[]
}

// How the user answered a ChatConfirm.
export type ConfirmAnswer = 'no' | 'yes' | 'always'

// Why a reply failed, in words the chat can explain.
//   noKey         no key saved for this provider
//   invalidKey    the provider refused the key
//   quota         out of credit or too many requests
//   network       no connection, or the server cannot be reached
//   model         the provider does not know the model
//   server        the provider failed or is overloaded
//   blocked       a request to another address was stopped
//   noSecureStorage  the key cannot be read on this computer
//   listenModel   the provider cannot turn speech into text with that model
//   heardNothing  the recording had no words in it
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
  | 'listenModel'
  | 'heardNothing'
  | 'unknown'

export interface AssistantError {
  kind: AssistantErrorKind
  // The provider's own message, when there is one (shown small, as is).
  detail?: string
  // The model it is about, when it is not the chat's.
  model?: string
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
  // Waiting for the user to say yes or no.
  confirm?: ChatConfirm
  // Set while Kopo's voice is on: the chat babbles the reply as it comes.
  voice?: VoiceVolume
  // Kopo can listen: the chat shows its microphone button.
  listen?: true
  // What the user said is being turned into text.
  hearing?: true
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
  // Chat to main: delete the current conversation.
  deleteConversation: 'chat:delete',
  // Chat to main: open the Hub on the AI page.
  openSettings: 'chat:open-settings',
  // Chat to main: close the chat (Escape).
  close: 'chat:close',
  // Chat to main: the answer to a ChatConfirm (id, ConfirmAnswer).
  answer: 'chat:answer',
  // Chat to main: Kopo's voice started or paused (its mouth follows).
  talking: 'chat:talking',
  // Chat to main: the microphone opened or closed (Kopo leans in).
  listening: 'chat:listening',
  // Chat to main: what the user said, as a WAV.
  recording: 'chat:recording',
  // Main to chat: a TalkCommand, from Kopo itself or the shortcut.
  talk: 'chat:talk',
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
  answer(id: string, answer: ConfirmAnswer): void
  // Deletes the current conversation; a new one starts.
  deleteConversation(): void
  setTalking(talking: boolean): void
  setListening(listening: boolean): void
  // A WAV made by `encodeWav`. The words become the user's next message.
  sendRecording(wav: Uint8Array): void
  onTalk(handler: (command: TalkCommand) => void): void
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
  // Tools Kopo uses without asking, with their names when the plugin is
  // still there.
  alwaysAllowed: { key: string; title: string; plugin: string }[]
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
