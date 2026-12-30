// Kopo's assistant: a core module, off until the user picks a provider and
// gives a key in the Hub. It keeps its settings and conversations in
// userData/assistant, the key in secrets.json (safeStorage), and talks only
// to the configured origin, through its own guarded session.
//
// It can use the tools the enabled plugins declare (contributes.tools). A
// tool that changes something runs only after the user says yes in the
// chat bubble. The chat page plays Kopo's voice, and records the user while
// they hold Kopo, the chat's button or the shortcut; the provider turns that
// into text, which is then a message like any other. Sight comes later.

import { ipcMain, session, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import {
  chatChannels,
  maxUserMessage,
  type AssistantCommandResult,
  type ActionOutcome,
  type AssistantError,
  type ChatConfirm,
  type ChatState,
  type ConfirmAnswer,
  type HubAssistant,
} from '../../shared/assistant/chat'
import { checkApiKey } from '../../shared/assistant/key'
import { isRecording, type TalkCommand } from '../../shared/assistant/listen'
import {
  allowAlways,
  allowedOrigin,
  assistantFile,
  baseUrlFor,
  changeAssistant,
  listenModelFor,
  modelFor,
  parseAssistantSettings,
  presetIds,
  presets,
  readiness,
  toolKey,
  type AssistantSettings,
  type PresetId,
} from '../../shared/assistant/settings'
import type { Size } from '../../shared/geometry'
import type { Locale } from '../../shared/i18n'
import { createJsonFile } from '../json-file'
import type { SecretStore } from '../plugins/api/secrets'
import type { PluginTool } from '../plugins/host'
import type { ToolOutcome } from '../plugins/tool-calls'
import type { PanelPlacement } from '../plugins/panel-frame'
import { chatSize, openChatWindow, type ChatWindow } from './chat-window'
import { createConversationStore } from './conversations'
import { effortFor } from './effort'
import { createGuardedFetch } from './guarded-fetch'
import { turnsFor } from './history'
import { guardMicrophone } from './microphone'
import { systemPrompt } from './persona'
import {
  providers,
  type ProviderConfig,
  type ToolCallRequest,
  type ToolResult,
  type Turn,
} from './providers'
import { streamReply, testConnection } from './stream'
import {
  assistantTools,
  checkToolInput,
  closingWords,
  confirmLines,
  maxCallsPerRound,
  maxToolRounds,
  resultContent,
  splitSay,
  toolSpecs,
  type AssistantTool,
} from './tools'
import { transcribe } from './transcribe'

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
  // Kopo's voice is heard: its mouth moves.
  onTalking(talking: boolean): void
  // The microphone is open: Kopo leans in.
  onListening(listening: boolean): void
  // Turned on or off, or listening was (the arc menu entry and the shortcuts
  // come and go).
  onAvailable(): void
  // Something the Hub's AI page shows changed.
  onChanged(): void
  openHub(): void
  // The tools of the enabled plugins, and how to call one.
  tools(): PluginTool[]
  callTool(pluginId: string, toolId: string, input: Record<string, unknown>): Promise<ToolOutcome>
}

export interface Assistant {
  start(): Promise<void>
  enabled(): boolean
  // Opens the chat, or closes it when it is open.
  toggleChat(): void
  closeChat(): void
  // Whether Kopo can be talked to: the user allowed it and the provider
  // takes sound.
  listens(): boolean
  // The user pressed or let go of Kopo or of the shortcut's keys. Opens the
  // chat when needed: its page has the microphone.
  talk(type: TalkCommand['type'], from: TalkCommand['from']): void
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
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`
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
  // The chat page is there to hear these; until then they wait.
  let chatReady = false
  let waitingTalk: TalkCommand[] = []
  // The chat only opened for the user to talk, and nothing was said yet.
  let openedToTalk = false
  let replying: AbortController | undefined
  // Settles when the reply being written is over.
  let replyDone: Promise<void> = Promise.resolve()
  // What the user said is on its way to becoming text.
  let hearing: AbortController | undefined
  // Models that refused the effort setting, until Kopo restarts.
  const noEffort = new Set<string>()
  const modelKey = () => `${settings.preset}/${modelFor(settings)}`
  let pending = ''
  let error: AssistantError | undefined
  // The question Kopo is asking, and how to answer it.
  let asking: { confirm: ChatConfirm; answer(answer: ConfirmAnswer): void } | undefined

  const fromChat = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    chat !== undefined && !chat.window.isDestroyed() && event.sender === chat.window.webContents

  const listens = (): boolean =>
    settings.enabled && settings.listens && presets[settings.preset].listen !== undefined

  guardMicrophone(
    session.defaultSession,
    (contents) => listens() && contents === chat?.window.webContents,
  )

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
      ...(asking ? { confirm: asking.confirm } : {}),
      ...(settings.voice ? { voice: settings.voiceVolume } : {}),
      ...(listens() ? { listen: true } : {}),
      ...(hearing ? { hearing: true } : {}),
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
    const model = modelFor(settings)
    const effort = noEffort.has(modelKey()) ? undefined : effortFor(settings.preset, model)
    return { baseUrl, apiKey, model, effort }
  }

  // Asks the user in the chat. No means no; so does a closed chat or a stop.
  function ask(confirm: ChatConfirm, signal: AbortSignal): Promise<ConfirmAnswer> {
    return new Promise((resolve) => {
      if (signal.aborted || !chat) {
        resolve('no')
        return
      }
      const done = (answer: ConfirmAnswer) => {
        if (asking?.confirm.id !== confirm.id) return
        asking = undefined
        signal.removeEventListener('abort', no)
        resolve(answer)
        void pushState()
      }
      const no = () => done('no')
      signal.addEventListener('abort', no)
      asking = { confirm, answer: done }
      void pushState()
    })
  }

  async function noteAction(tool: AssistantTool, outcome: ActionOutcome): Promise<void> {
    await conversations.append({
      role: 'action',
      text: tool.tool.title,
      plugin: tool.pluginName,
      outcome,
      at: Date.now(),
    })
    await pushState()
  }

  // Runs one call the model asked for, and says what came of it. `say` is what
  // Kopo tells the user, set only when a change worked.
  async function runCall(
    call: ToolCallRequest,
    tools: readonly AssistantTool[],
    signal: AbortSignal,
    think: (on: boolean) => void,
  ): Promise<{ result: ToolResult; say?: string }> {
    const answer = (outcome: ToolOutcome) => ({
      result: { id: call.id, name: call.name, ...resultContent(outcome) },
    })
    const tool = tools.find((candidate) => candidate.name === call.name)
    if (!tool) return answer({ ok: false, error: `There is no tool "${call.name}".` })
    const split = splitSay(tool.tool, call.arguments)
    const checked = checkToolInput(tool.tool.input, split.arguments)
    if (!checked.ok) return answer({ ok: false, error: checked.error })
    const key = toolKey(tool.pluginId, tool.tool.id)
    // The user may have said once that Kopo can always use this tool.
    if (tool.tool.changes && !settings.alwaysAllow.includes(key)) {
      think(false)
      const reply = await ask(
        {
          id: crypto.randomUUID(),
          title: tool.tool.title,
          plugin: tool.pluginName,
          lines: confirmLines(tool.tool.input, checked.input),
        },
        signal,
      )
      if (reply === 'no') {
        await noteAction(tool, 'declined')
        return answer({ ok: false, error: 'The user said no. Do not try again unless they ask.' })
      }
      if (reply === 'always') await save(allowAlways(settings, key))
    }
    if (signal.aborted) return answer({ ok: false, error: 'Stopped by the user.' })
    const outcome = await options.callTool(tool.pluginId, tool.tool.id, checked.input)
    await noteAction(tool, outcome.ok ? 'done' : 'failed')
    return { ...answer(outcome), ...(outcome.ok && split.say ? { say: split.say } : {}) }
  }

  // Saves what Kopo wrote so far as its own message.
  async function keepPending(cut: boolean): Promise<void> {
    const text = pending.trim()
    pending = ''
    if (!text) return
    await conversations.append({
      role: 'kopo',
      text,
      at: Date.now(),
      ...(cut ? { cut: true } : {}),
    })
  }

  async function reply(): Promise<void> {
    const controller = new AbortController()
    replying = controller
    pending = ''
    error = undefined
    let thinking = false
    const think = (on: boolean) => {
      if (thinking === on) return
      thinking = on
      options.onThinking(on)
    }
    think(true)
    await pushState()
    try {
      const config = await providerConfig()
      if ('kind' in config) {
        error = config
        return
      }
      const refusing = modelKey()
      const provider = providers[presets[settings.preset].kind]
      const tools = assistantTools(options.tools())
      const specs = toolSpecs(tools)
      const system = systemPrompt({
        locale: options.locale(),
        date: today(),
        hasTools: tools.length > 0,
      })
      const turns: Turn[] = turnsFor(await conversations.current())
      for (let round = 0; ; round++) {
        think(true)
        const result = await streamReply({
          fetch: guardedFetch,
          provider,
          config,
          system,
          turns,
          // The last round gets no tools, so the model has to answer.
          tools: round < maxToolRounds ? specs : [],
          signal: controller.signal,
          onText(text) {
            think(false)
            pending += text
            sendDelta(text)
          },
          onEffortRefused() {
            noEffort.add(refusing)
            config.effort = undefined
          },
        })
        if (!result.ok) {
          await keepPending(true)
          if (!result.stopped) error = result.error
          break
        }
        if (result.calls.length === 0 || round >= maxToolRounds) {
          await keepPending(result.cut)
          break
        }
        // What Kopo said before using the tools stays above them.
        await keepPending(false)
        await pushState()
        turns.push({ role: 'assistant', text: result.text, raw: result.raw })
        const results: ToolResult[] = []
        const says: (string | undefined)[] = []
        for (const [index, call] of result.calls.entries()) {
          if (index >= maxCallsPerRound) {
            says.push(undefined)
            results.push({
              id: call.id,
              name: call.name,
              ...resultContent({ ok: false, error: 'Too many tool calls at once.' }),
            })
            continue
          }
          const ran = await runCall(call, tools, controller.signal, think)
          results.push(ran.result)
          says.push(ran.say)
        }
        turns.push({ role: 'tool', results })
        if (controller.signal.aborted) break
        const words = closingWords(says)
        if (words) {
          // The model said it all with its calls: no need to ask it again.
          think(false)
          pending = words
          sendDelta(words)
          await keepPending(false)
          break
        }
      }
    } catch (failure) {
      console.error('The assistant failed:', failure)
      error = { kind: 'unknown' }
    } finally {
      think(false)
      asking = undefined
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
    replyDone = reply()
    await replyDone
  }

  // What the user said becomes text, then a message like a typed one. The
  // recording is only ever in memory.
  async function hear(audio: unknown): Promise<void> {
    const { listen } = presets[settings.preset]
    if (hearing || !listen || !listens() || !isRecording(audio)) return
    const controller = new AbortController()
    hearing = controller
    openedToTalk = false
    let text = ''
    try {
      // Talking cut Kopo off: let it stop first.
      await replyDone
      error = undefined
      options.onThinking(true)
      await pushState()
      const config = await providerConfig()
      if ('kind' in config) {
        error = config
        return
      }
      const model = listenModelFor(settings)
      const result = await transcribe({
        fetch: guardedFetch,
        kind: listen.kind,
        config: { ...config, model, effort: effortFor(settings.preset, model) },
        audio,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!result.ok) {
        if (!result.stopped) error = result.error
      } else if (result.text) {
        text = result.text
      } else {
        error = { kind: 'heardNothing' }
      }
    } catch (failure) {
      console.error('Kopo could not listen:', failure)
      error = { kind: 'unknown' }
    } finally {
      hearing = undefined
      if (text) {
        await send(text)
      } else {
        options.onThinking(false)
        await pushState()
      }
    }
  }

  function stopAll(): void {
    hearing?.abort()
    replying?.abort()
  }

  function closeChat(): void {
    chat?.close()
  }

  function openChat(takesFocus: boolean): void {
    chatReady = false
    waitingTalk = []
    openedToTalk = false
    chat = openChatWindow(options.place(chatSize), takesFocus, () => {
      chat = undefined
      // Nobody is left to answer: the question gets a no.
      asking?.answer('no')
      // Words not turned into text yet are dropped.
      hearing?.abort()
      // The voice and the microphone stop with their page.
      options.onTalking(false)
      options.onListening(false)
      options.onChatOpen(false)
    })
    options.onChatOpen(true)
  }

  function talk(type: TalkCommand['type'], from: TalkCommand['from']): void {
    if (!chat) {
      if (type !== 'press' || !listens()) return
      // Holding Kopo, the button is still down: the focus comes after.
      openChat(from === 'key')
      openedToTalk = true
    } else if (from === 'key') {
      chat.focus()
    }
    if (type === 'cancel' && openedToTalk) {
      closeChat()
      return
    }
    if (type === 'release') {
      openedToTalk = false
      chat?.focus()
    }
    const command: TalkCommand = { type, from, at: Date.now() }
    if (chatReady) chat?.window.webContents.send(chatChannels.talk, command)
    else waitingTalk.push(command)
  }

  ipcMain.handle(chatChannels.getState, async (event) => {
    if (!fromChat(event)) throw new Error('Not the chat')
    const state = await chatState()
    if (!chatReady) {
      chatReady = true
      for (const command of waitingTalk) chat?.window.webContents.send(chatChannels.talk, command)
      waitingTalk = []
    }
    return state
  })
  ipcMain.on(chatChannels.send, (event, text: unknown) => {
    if (fromChat(event)) void send(text)
  })
  ipcMain.on(chatChannels.stop, (event) => {
    if (fromChat(event)) stopAll()
  })
  ipcMain.on(chatChannels.newConversation, (event) => {
    if (!fromChat(event)) return
    stopAll()
    error = undefined
    void conversations.startNew().then(pushState)
  })
  ipcMain.on(chatChannels.openSettings, (event) => {
    if (fromChat(event)) options.openHub()
  })
  ipcMain.on(chatChannels.close, (event) => {
    if (fromChat(event)) closeChat()
  })
  ipcMain.on(chatChannels.answer, (event, id: unknown, answer: unknown) => {
    if (!fromChat(event) || !asking || asking.confirm.id !== id) return
    asking.answer(answer === 'yes' || answer === 'always' ? answer : 'no')
  })
  ipcMain.on(chatChannels.talking, (event, talking: unknown) => {
    if (fromChat(event)) options.onTalking(talking === true)
  })
  ipcMain.on(chatChannels.listening, (event, listening: unknown) => {
    if (fromChat(event)) options.onListening(listening === true && listens())
  })
  ipcMain.on(chatChannels.recording, (event, audio: unknown) => {
    if (fromChat(event)) void hear(audio)
  })
  ipcMain.on(chatChannels.deleteConversation, (event) => {
    if (!fromChat(event)) return
    stopAll()
    error = undefined
    void conversations
      .deleteCurrent()
      .then(pushState)
      .then(() => options.onChanged())
  })

  async function save(next: AssistantSettings): Promise<void> {
    await settingsFile.write(assistantFile(next))
    const wasEnabled = settings.enabled
    const listened = listens()
    settings = next
    if (wasEnabled && !next.enabled) {
      stopAll()
      closeChat()
    }
    if (!listens()) hearing?.abort()
    if (wasEnabled !== next.enabled || listened !== listens()) options.onAvailable()
    await pushState()
    options.onChanged()
  }

  return {
    async start() {
      settings = parseAssistantSettings(await settingsFile.read())
      if (settings.enabled) options.onAvailable()
    },
    enabled: () => settings.enabled,
    toggleChat() {
      if (!settings.enabled) return
      if (chat) closeChat()
      else openChat(true)
    },
    closeChat,
    listens,
    talk,
    async hubView() {
      const keys = {} as Record<PresetId, boolean>
      for (const preset of presetIds) keys[preset] = await hasKey(preset)
      return {
        settings,
        keys,
        secureStorage: options.secureStorage(),
        conversations: await conversations.count(),
        alwaysAllowed: settings.alwaysAllow.map((key) => {
          const found = options
            .tools()
            .find((entry) => toolKey(entry.pluginId, entry.tool.id) === key)
          return { key, title: found?.tool.title ?? key, plugin: found?.pluginName ?? '' }
        }),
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
            stopAll()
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
      stopAll()
      closeChat()
      for (const channel of [
        chatChannels.send,
        chatChannels.stop,
        chatChannels.newConversation,
        chatChannels.openSettings,
        chatChannels.close,
        chatChannels.answer,
        chatChannels.deleteConversation,
        chatChannels.talking,
        chatChannels.listening,
        chatChannels.recording,
      ]) {
        ipcMain.removeAllListeners(channel)
      }
      ipcMain.removeHandler(chatChannels.getState)
    },
  }
}
