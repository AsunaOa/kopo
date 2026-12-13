// Conversations kept on this computer, in userData/assistant/conversations.json.
// The last one is the current one; a new conversation starts a new entry.
// Old conversations and old messages are dropped past the limits below.

import type { ChatMessage } from '../../shared/assistant/chat'
import type { JsonFile } from '../json-file'

export const conversationLimits = {
  conversations: 50,
  messages: 400,
  // Characters in one message.
  text: 40_000,
} as const

export interface Conversation {
  id: string
  startedAt: number
  messages: ChatMessage[]
}

interface ConversationsFile {
  schemaVersion: 1
  conversations: Conversation[]
}

function parseMessage(value: unknown): ChatMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { role, text, at, cut, outcome, plugin } = value as Record<string, unknown>
  if (role !== 'user' && role !== 'kopo' && role !== 'action') return undefined
  if (typeof text !== 'string' || typeof at !== 'number' || !Number.isFinite(at)) return undefined
  const message: ChatMessage = { role, text: text.slice(0, conversationLimits.text), at }
  if (cut === true) message.cut = true
  if (role === 'action') {
    if (outcome !== 'done' && outcome !== 'declined' && outcome !== 'failed') return undefined
    message.outcome = outcome
    if (typeof plugin === 'string') message.plugin = plugin.slice(0, 100)
  }
  return message
}

// Whatever is in the file becomes a list of conversations. Pure.
export function parseConversations(raw: unknown): Conversation[] {
  if (typeof raw !== 'object' || raw === null) return []
  const { schemaVersion, conversations } = raw as Record<string, unknown>
  if (schemaVersion !== 1 || !Array.isArray(conversations)) return []
  const out: Conversation[] = []
  for (const item of conversations) {
    if (typeof item !== 'object' || item === null) continue
    const { id, startedAt, messages } = item as Record<string, unknown>
    if (typeof id !== 'string' || typeof startedAt !== 'number' || !Array.isArray(messages))
      continue
    const parsed = messages.map(parseMessage).filter((m): m is ChatMessage => m !== undefined)
    out.push({ id, startedAt, messages: parsed.slice(-conversationLimits.messages) })
  }
  return out.slice(-conversationLimits.conversations)
}

export interface ConversationStore {
  // The messages of the current conversation (empty when there is none).
  current(): Promise<ChatMessage[]>
  // Adds a message to the current conversation and returns its index.
  append(message: ChatMessage): Promise<number>
  // Starts a new, empty conversation.
  startNew(): Promise<void>
  count(): Promise<number>
  // Deletes the current conversation; the next message starts a new one.
  deleteCurrent(): Promise<void>
  // Deletes every conversation.
  clear(): Promise<void>
}

export function createConversationStore(
  file: JsonFile,
  now: () => number = Date.now,
  newId: () => string = () => now().toString(36) + Math.random().toString(36).slice(2, 8),
): ConversationStore {
  let loaded: Promise<Conversation[]> | undefined
  const data = () => (loaded ??= file.read().then(parseConversations))
  const save = async (conversations: Conversation[]) => {
    const value: ConversationsFile = { schemaVersion: 1, conversations }
    await file.write(value)
  }
  // The current conversation, made when there is none or the last one was closed.
  let fresh = false

  async function currentConversation(): Promise<Conversation> {
    const conversations = await data()
    const last = conversations[conversations.length - 1]
    if (last && !fresh) return last
    fresh = false
    const next: Conversation = { id: newId(), startedAt: now(), messages: [] }
    conversations.push(next)
    while (conversations.length > conversationLimits.conversations) conversations.shift()
    return next
  }

  return {
    async current() {
      if (fresh) return []
      const conversations = await data()
      return [...(conversations[conversations.length - 1]?.messages ?? [])]
    },
    async append(message) {
      const conversation = await currentConversation()
      conversation.messages.push({
        ...message,
        text: message.text.slice(0, conversationLimits.text),
      })
      while (conversation.messages.length > conversationLimits.messages)
        conversation.messages.shift()
      await save(await data())
      return conversation.messages.length - 1
    },
    async startNew() {
      const conversations = await data()
      const last = conversations[conversations.length - 1]
      // An empty conversation is reused rather than kept.
      if (last && last.messages.length === 0) return
      fresh = true
    },
    async count() {
      return (await data()).filter((conversation) => conversation.messages.length > 0).length
    },
    async deleteCurrent() {
      const conversations = await data()
      // A new conversation not written to yet: nothing to delete.
      if (!fresh) conversations.pop()
      // The one before is not current again: the next message starts anew.
      fresh = true
      await save(conversations)
    },
    async clear() {
      const conversations = await data()
      conversations.length = 0
      fresh = false
      await save(conversations)
    },
  }
}
