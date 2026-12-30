import { describe, expect, it } from 'vitest'
import { checkApiKey } from './key'
import {
  allowAlways,
  allowedOrigin,
  assistantFile,
  baseUrlFor,
  changeAssistant,
  checkBaseUrl,
  checkModel,
  defaultAssistantSettings,
  listenModelFor,
  modelFor,
  parseAssistantSettings,
  presets,
  readiness,
  type AssistantSettings,
} from './settings'

const base: AssistantSettings = { ...defaultAssistantSettings, models: {}, listenModels: {} }

describe('assistant settings', () => {
  it('starts off, so nothing is sent', () => {
    expect(defaultAssistantSettings.enabled).toBe(false)
    expect(readiness(base, true)).toBe('off')
  })

  it('reads a file and drops what is wrong', () => {
    const settings = parseAssistantSettings({
      schemaVersion: 1,
      enabled: true,
      preset: 'mistral',
      models: { mistral: 'mistral-small-latest', gemini: 'bad model!', nope: 'x' },
      customBaseUrl: 'http://example.com/v1',
    })
    expect(settings).toEqual({
      enabled: true,
      preset: 'mistral',
      models: { mistral: 'mistral-small-latest' },
      customBaseUrl: '',
      alwaysAllow: [],
      voice: false,
      voiceVolume: 'medium',
      listens: false,
      listenModels: {},
    })
    expect(parseAssistantSettings({ schemaVersion: 2, enabled: true })).toEqual(base)
    expect(parseAssistantSettings('junk')).toEqual(base)
    expect(parseAssistantSettings(assistantFile({ ...base, enabled: true }))).toEqual({
      ...base,
      enabled: true,
    })
  })

  it('remembers tools the user always allows, until the Hub forgets them', () => {
    const one = allowAlways(base, 'kopo.timer/start')
    expect(one.alwaysAllow).toEqual(['kopo.timer/start'])
    expect(allowAlways(one, 'kopo.timer/start')).toBe(one)
    // Not a plugin tool key: ignored.
    expect(allowAlways(base, 'timer start').alwaysAllow).toEqual([])
    expect(
      parseAssistantSettings(
        assistantFile({ ...base, alwaysAllow: ['kopo.notes/create', 'bad', 'kopo.notes/create'] }),
      ).alwaysAllow,
    ).toEqual(['kopo.notes/create'])
    const forgot = changeAssistant(one, { type: 'forgetAllow', value: 'kopo.timer/start' })
    expect(forgot.ok && forgot.settings.alwaysAllow).toEqual([])
  })

  it('keeps the voice off until asked, with a known volume', () => {
    expect(base.voice).toBe(false)
    const on = changeAssistant(base, { type: 'voice', value: true })
    expect(on.ok && on.settings.voice).toBe(true)
    const loud = changeAssistant(base, { type: 'voiceVolume', value: 'high' })
    expect(loud.ok && loud.settings.voiceVolume).toBe('high')
    expect(changeAssistant(base, { type: 'voiceVolume', value: 11 }).ok).toBe(false)
    expect(changeAssistant(base, { type: 'voice', value: 'yes' }).ok).toBe(false)
    const read = parseAssistantSettings({ schemaVersion: 1, voice: true, voiceVolume: 'huge' })
    expect([read.voice, read.voiceVolume]).toEqual([true, 'medium'])
  })

  it('keeps the microphone off until asked, with a model per provider', () => {
    expect(base.listens).toBe(false)
    expect(changeAssistant(base, { type: 'listens', value: 1 }).ok).toBe(false)
    const on = changeAssistant({ ...base, preset: 'openai' }, { type: 'listens', value: true })
    if (!on.ok) throw new Error('refused')
    expect(on.settings.listens).toBe(true)
    expect(listenModelFor(on.settings)).toBe('gpt-transcribe')
    const other = changeAssistant(on.settings, { type: 'listenModel', value: 'my-model' })
    expect(other.ok && listenModelFor(other.settings)).toBe('my-model')
    expect(other.ok && modelFor(other.settings)).toBe(modelFor(on.settings))
    expect(changeAssistant(base, { type: 'listenModel', value: 'a b' }).ok).toBe(false)
    // Gemini listens with the chat's model.
    const gemini = { ...base, preset: 'gemini' as const, models: { gemini: 'gemini-x' } }
    expect(listenModelFor(gemini)).toBe('gemini-x')
    expect(presets.anthropic.listen).toBeUndefined()
    const read = parseAssistantSettings({
      schemaVersion: 1,
      listens: true,
      listenModels: { openai: 'm-1', nope: 'x', mistral: 'a b' },
    })
    expect([read.listens, read.listenModels]).toEqual([true, { openai: 'm-1' }])
  })

  it('fills the address of ready-made presets', () => {
    const gemini = { ...base, preset: 'gemini' as const }
    expect(baseUrlFor(gemini)).toBe('https://generativelanguage.googleapis.com/v1beta/openai')
    expect(allowedOrigin(gemini)).toBe('https://generativelanguage.googleapis.com')
    expect(presets.mistral.kind).toBe('openai-compatible')
    expect(modelFor(gemini)).toBe(presets.gemini.defaultModel)
  })

  it('needs an address, a model and a key for a custom server', () => {
    const custom: AssistantSettings = { ...base, enabled: true, preset: 'custom' }
    expect(readiness(custom, true)).toBe('noBaseUrl')
    const withUrl = { ...custom, customBaseUrl: 'http://localhost:11434/v1' }
    expect(readiness(withUrl, true)).toBe('noModel')
    const withModel = { ...withUrl, models: { custom: 'llama3.3:70b' } }
    expect(readiness(withModel, false)).toBe('noKey')
    expect(readiness(withModel, true)).toBeUndefined()
    expect(allowedOrigin(withModel)).toBe('http://localhost:11434')
  })

  it('accepts https anywhere and http only on this computer', () => {
    expect(checkBaseUrl('https://api.example.com/v1/')).toEqual({
      ok: true,
      url: 'https://api.example.com/v1',
    })
    expect(checkBaseUrl('http://127.0.0.1:1234/v1').ok).toBe(true)
    expect(checkBaseUrl('http://[::1]:8080').ok).toBe(true)
    expect(checkBaseUrl('http://kopo.localhost/v1').ok).toBe(true)
    expect(checkBaseUrl('http://192.168.1.4/v1')).toEqual({ ok: false, problem: 'insecure' })
    expect(checkBaseUrl('https://user:pw@example.com')).toEqual({
      ok: false,
      problem: 'credentials',
    })
    expect(checkBaseUrl('https://example.com/v1?key=1')).toEqual({ ok: false, problem: 'invalid' })
    expect(checkBaseUrl('file:///etc')).toEqual({ ok: false, problem: 'invalid' })
    expect(checkBaseUrl('not a url')).toEqual({ ok: false, problem: 'invalid' })
  })

  it('checks model names', () => {
    expect(checkModel(' claude-opus-5-5 ')).toBe('claude-opus-5-5')
    expect(checkModel('models/gemini-3.8-flash')).toBe('models/gemini-3.8-flash')
    expect(checkModel('qwen3:30b-a3b')).toBe('qwen3:30b-a3b')
    expect(checkModel('two words')).toBeUndefined()
    expect(checkModel('')).toBeUndefined()
    expect(checkModel(42)).toBeUndefined()
  })

  it('applies changes from the Hub and refuses bad ones', () => {
    const on = changeAssistant(base, { type: 'enabled', value: true })
    expect(on.ok && on.settings.enabled).toBe(true)
    const preset = changeAssistant(base, { type: 'preset', value: 'openai' })
    expect(preset.ok && preset.settings.preset).toBe('openai')
    const model = changeAssistant(base, { type: 'model', value: 'claude-haiku-5-5' })
    expect(model.ok && model.settings.models).toEqual({ anthropic: 'claude-haiku-5-5' })
    if (!model.ok) return
    const reset = changeAssistant(model.settings, { type: 'model', value: '  ' })
    expect(reset.ok && reset.settings.models).toEqual({})
    expect(changeAssistant(base, { type: 'baseUrl', value: 'http://10.0.0.2' })).toEqual({
      ok: false,
      reason: 'insecure',
    })
    expect(changeAssistant(base, { type: 'preset', value: 'other' }).ok).toBe(false)
    expect(changeAssistant(base, { type: 'enabled', value: 'yes' }).ok).toBe(false)
    expect(changeAssistant(base, null).ok).toBe(false)
  })

  it('checks the shape of API keys only', () => {
    expect(checkApiKey('  sk-ant-api03-abcdef  ')).toBe('sk-ant-api03-abcdef')
    expect(checkApiKey('short')).toBeUndefined()
    expect(checkApiKey('has a space in it')).toBeUndefined()
    expect(checkApiKey('line\nbreak-key-123')).toBeUndefined()
    expect(checkApiKey(undefined)).toBeUndefined()
  })
})
