// How much a model thinks before it answers. Models that reason do it for a
// while by default, which is long for a chat in a bubble, so Kopo asks for
// the least each family takes. Models it does not know get nothing: the
// setting is refused by those that do not reason. Pure.

import type { PresetId } from '../../shared/assistant/settings'

export type Effort = 'none' | 'low'

export function effortFor(preset: PresetId, model: string): Effort | undefined {
  const name = model.replace(/^models\//, '')
  switch (preset) {
    case 'anthropic':
      return /^claude-(fable|mythos|opus|sonnet|haiku)-5/.test(name) ? 'low' : undefined
    case 'openai':
      return /^(gpt-[5-9]|o\d)/.test(name) ? 'low' : undefined
    case 'gemini':
      // Flash-Lite already thinks as little as it can unless told otherwise.
      return /^gemini-/.test(name) && !name.includes('flash-lite') ? 'low' : undefined
    case 'mistral':
      if (/^mistral-large/.test(name)) return 'low'
      return /^mistral-(small|medium)/.test(name) ? 'none' : undefined
    case 'custom':
      return undefined
  }
}
