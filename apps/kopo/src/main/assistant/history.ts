// What part of a conversation goes with a request: the latest messages that
// fit in a budget, starting with one of the user's, as every provider wants.
// Pure.

import type { ChatMessage } from '../../shared/assistant/chat'
import type { Turn } from './providers'

// About 15,000 tokens of conversation: plenty for a chat in a bubble.
export const historyBudget = 60_000

export function turnsFor(messages: readonly ChatMessage[], budget = historyBudget): Turn[] {
  const turns: Turn[] = []
  let used = 0
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    // Actions are shown to the user; the model learns about them from the
    // tools again when it needs to.
    if (!message || message.role === 'action' || message.text.trim() === '') continue
    // The last message always goes, even when it is long on its own.
    if (turns.length > 0 && used + message.text.length > budget) break
    used += message.text.length
    turns.unshift({ role: message.role === 'kopo' ? 'assistant' : 'user', text: message.text })
  }
  while (turns.length > 0 && turns[0]?.role !== 'user') turns.shift()
  return turns
}
