import { describe, expect, it } from 'vitest'
import { presetIds, presets } from '../../shared/assistant/settings'
import { effortFor } from './effort'

describe('effortFor', () => {
  it('asks for the least thinking each family takes', () => {
    expect(effortFor('anthropic', 'claude-opus-5-5')).toBe('low')
    expect(effortFor('openai', 'gpt-6.3-astra')).toBe('low')
    expect(effortFor('gemini', 'gemini-3.8-flash')).toBe('low')
    expect(effortFor('gemini', 'models/gemini-3.8-flash')).toBe('low')
    expect(effortFor('mistral', 'mistral-large-latest')).toBe('low')
    expect(effortFor('mistral', 'mistral-medium-latest')).toBe('none')
    for (const preset of presetIds) {
      if (preset === 'custom') continue
      expect(effortFor(preset, presets[preset].defaultModel)).toBeDefined()
    }
  })

  it('says nothing to models that may refuse it or are already quick', () => {
    expect(effortFor('anthropic', 'claude-haiku-4-5')).toBeUndefined()
    expect(effortFor('openai', 'gpt-4o')).toBeUndefined()
    expect(effortFor('gemini', 'gemini-3.5-flash-lite')).toBeUndefined()
    expect(effortFor('gemini', 'gemma-3')).toBeUndefined()
    expect(effortFor('mistral', 'codestral-latest')).toBeUndefined()
    expect(effortFor('custom', 'gpt-6-luna')).toBeUndefined()
  })
})
