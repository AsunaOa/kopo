// The AI page: Kopo's assistant. On or off, the provider, its API key (saved
// or forgotten, never shown again), the model, the address of a custom
// server, a connection test, Kopo's voice, listening, the shortcuts and the
// conversations kept on this computer. The main process checks everything it
// gets.

import type {
  AssistantCommand,
  AssistantCommandResult,
  AssistantError,
  HubAssistant,
  TestResult,
} from '../../../shared/assistant/chat'
import {
  listenModelFor,
  modelFor,
  presetIds,
  presets,
  voiceVolumes,
  type PresetId,
} from '../../../shared/assistant/settings'
import type { MessageKey } from '../../../shared/i18n'
import { row, section, type HubContext, type View } from './controls'
import { h, uniqueId } from './dom'
import { createVoice } from '../voice/voice'
import { shortcutField } from './shortcut-field'

const bridge = () => window.kopoHub
// To hear Kopo's voice from this page.
const preview = createVoice('medium')

const presetNames: Record<Exclude<PresetId, 'custom'>, string> = {
  // Company names stay as they are in every language.
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  mistral: 'Mistral',
  gemini: 'Gemini',
}

let listening = false
let reloadPage: (() => void) | undefined

export function aiPage(ctx: HubContext): View {
  const { t } = ctx
  let data: HubAssistant | undefined
  // The last test, until something changes.
  let test: { preset: PresetId; text: string; ok: boolean } | undefined
  let testing = false
  const body = h('div', { class: 'cards' })

  const run = async (command: AssistantCommand): Promise<AssistantCommandResult> => {
    const result = await bridge().runAssistantCommand(command)
    if (command.type !== 'test') test = undefined
    await load()
    return result
  }

  function errorText(error: AssistantError): string {
    return t(`hub.ai.error.${error.kind}` as MessageKey)
  }

  function testText(result: TestResult, model: string): { text: string; ok: boolean } {
    if (!result.ok) {
      const detail = result.error.detail ? ` (${result.error.detail})` : ''
      return { text: errorText(result.error) + detail, ok: false }
    }
    if (result.modelFound === true) return { text: t('hub.ai.test.ok'), ok: true }
    if (result.modelFound === false)
      return { text: t('hub.ai.test.okNoModel', { model }), ok: true }
    return { text: t('hub.ai.test.okNoList'), ok: true }
  }

  // A row of this page; `control` is built for each render.
  function line(
    label: string,
    description: string | undefined,
    control: HTMLElement,
    note?: { text: string; error?: boolean },
  ): HTMLElement {
    const labelId = uniqueId('label')
    // The control itself, or the fields inside it.
    const labelled = [...control.querySelectorAll('[data-labelled]')]
    if (control.matches('[data-labelled]')) labelled.push(control)
    labelled.forEach((el) => el.setAttribute('aria-labelledby', labelId))
    return h(
      'div',
      { class: 'row' },
      h(
        'div',
        { class: 'row-text' },
        h('p', { class: 'row-label', id: labelId }, label),
        description ? h('p', { class: 'row-description' }, description) : undefined,
        note
          ? h(
              'p',
              { class: note.error ? 'error' : 'note', role: note.error ? 'alert' : 'status' },
              note.text,
            )
          : undefined,
      ),
      h('div', { class: 'row-control setting-control' }, control),
    )
  }

  function switchControl(on: boolean, focus: string, change: () => void): HTMLButtonElement {
    const button = h(
      'button',
      {
        type: 'button',
        role: 'switch',
        class: 'switch',
        'aria-checked': String(on),
        'data-labelled': '',
        'data-focus': focus,
      },
      h('span', { class: 'switch-knob' }),
    )
    button.addEventListener('click', change)
    return button
  }

  // A row of buttons, one of them picked. Arrow keys move between them.
  function radioControl<T extends string>(
    options: { value: T; label: string }[],
    current: T,
    focus: string,
    change: (value: T) => void,
  ): HTMLElement {
    const group = h('div', { class: 'choices', role: 'radiogroup', 'data-labelled': '' })
    const buttons = options.map(({ value, label }) => {
      const picked = value === current
      const button = h(
        'button',
        {
          type: 'button',
          role: 'radio',
          class: 'choice',
          'aria-checked': String(picked),
          'data-focus': `${focus}:${value}`,
        },
        label,
      )
      button.tabIndex = picked ? 0 : -1
      button.addEventListener('click', () => {
        if (!picked) change(value)
      })
      return button
    })
    group.append(...buttons)
    group.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
      if (!step) return
      event.preventDefault()
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const next = buttons[(at + step + buttons.length) % buttons.length]
      next?.focus()
      next?.click()
    })
    return group
  }

  function switchRow(current: HubAssistant): HTMLElement {
    const on = current.settings.enabled
    const button = switchControl(on, 'enabled', () => {
      void run({ type: 'change', change: { type: 'enabled', value: !on } })
    })
    return line(t('hub.ai.enabled.label'), t('hub.ai.enabled.description'), button)
  }

  function providerRow(current: HubAssistant): HTMLElement {
    const options = presetIds.map((value) => ({
      value,
      label: value === 'custom' ? t('hub.ai.provider.custom') : presetNames[value],
    }))
    const group = radioControl(options, current.settings.preset, 'preset', (value) => {
      void run({ type: 'change', change: { type: 'preset', value } })
    })
    return line(t('hub.ai.provider.label'), t('hub.ai.provider.description'), group)
  }

  function voiceCard(current: HubAssistant): HTMLElement {
    const { voice: on, voiceVolume } = current.settings
    const power = switchControl(on, 'voice', () => {
      preview.stop()
      void run({ type: 'change', change: { type: 'voice', value: !on } })
    })
    const volumes = voiceVolumes.map((value) => ({
      value,
      label: t(`hub.ai.voice.volume.${value}`),
    }))
    const volume = radioControl(volumes, voiceVolume, 'volume', (value) => {
      void run({ type: 'change', change: { type: 'voiceVolume', value } })
    })
    const listen = h(
      'button',
      { type: 'button', class: 'button', 'data-focus': 'listen' },
      t('hub.ai.voice.listen'),
    )
    listen.addEventListener('click', () => {
      preview.stop()
      preview.push(t('hub.ai.voice.sample'))
      preview.end()
    })
    preview.setVolume(voiceVolume)
    return h(
      'section',
      { class: 'card' },
      h('h2', {}, t('hub.ai.voice.title')),
      h(
        'div',
        { class: 'stack' },
        line(t('hub.ai.voice.label'), t('hub.ai.voice.description'), power),
        line(t('hub.ai.voice.volume.label'), undefined, volume),
        line(t('hub.ai.voice.try'), t('hub.ai.voice.sample'), listen),
      ),
    )
  }

  // The shortcut's row stays the same element: it may be recording keys.
  function listenCard(current: HubAssistant): HTMLElement {
    const { preset, listens: on, listenModels } = current.settings
    const card = (...rows: (HTMLElement | undefined)[]) =>
      h(
        'section',
        { class: 'card' },
        h('h2', {}, t('hub.ai.listen.title')),
        h('div', { class: 'stack' }, ...rows),
      )
    if (!presets[preset].listen) {
      const power = switchControl(false, 'listens', () => undefined)
      power.disabled = true
      return card(line(t('hub.ai.listen.label'), t('hub.ai.listen.unavailable'), power))
    }
    const power = switchControl(on, 'listens', () => {
      void run({ type: 'change', change: { type: 'listens', value: !on } })
    })
    const fallback = listenModelFor({ ...current.settings, listenModels: {} })
    const model = h('input', {
      type: 'text',
      class: 'field',
      autocomplete: 'off',
      spellcheck: 'false',
      maxlength: '128',
      placeholder: fallback,
      'data-labelled': '',
      'data-focus': 'listenModel',
    })
    model.value = listenModels[preset] ?? ''
    const report = h('p', { class: 'error', role: 'alert', hidden: '' })
    model.addEventListener('change', () => {
      if (model.value.trim() === (listenModels[preset] ?? '')) return
      const change = { type: 'listenModel', value: model.value } as const
      void run({ type: 'change', change }).then((result) => {
        if (result.ok) return
        report.replaceChildren(t('hub.ai.model.invalid'))
        report.hidden = false
      })
    })
    const description = t('hub.ai.listen.model.description', { model: fallback })
    const modelRow = line(t('hub.ai.listen.model.label'), description, model)
    modelRow.querySelector('.row-text')?.append(report)
    return card(
      line(t('hub.ai.listen.label'), t('hub.ai.listen.description'), power),
      modelRow,
      talkShortcut.el,
    )
  }

  function keyRow(current: HubAssistant): HTMLElement {
    const preset = current.settings.preset
    const saved = current.keys[preset]
    const control = h('div', { class: 'buttons' })
    let note: { text: string; error?: boolean } = {
      text: saved ? t('hub.ai.key.saved') : t('hub.ai.key.notSaved'),
    }
    if (!current.secureStorage) note = { text: t('hub.ai.key.noSecureStorage'), error: true }
    const input = h('input', {
      type: 'password',
      class: 'field',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: t('hub.ai.key.placeholder'),
      'data-labelled': '',
      'data-focus': 'key',
    })
    input.disabled = !current.secureStorage
    const store = h('button', { type: 'button', class: 'button small' }, t('hub.ai.key.save'))
    store.disabled = !current.secureStorage
    const report = h('p', { class: 'error', role: 'alert', hidden: '' })
    store.addEventListener('click', () => {
      const value = input.value
      if (!value) return
      input.value = ''
      void run({ type: 'key', value }).then((result) => {
        if (result.ok) return
        const message =
          result.reason === 'badKey'
            ? t('hub.ai.key.bad')
            : result.reason === 'noSecureStorage'
              ? t('hub.ai.key.noSecureStorage')
              : t('hub.error.failed')
        el.querySelector('[data-key-error]')?.replaceChildren(message)
        el.querySelector('[data-key-error]')?.removeAttribute('hidden')
      })
    })
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') store.click()
    })
    control.append(input, store)
    if (saved) {
      const forget = h(
        'button',
        { type: 'button', class: 'button small danger', 'data-focus': 'forget' },
        t('hub.ai.key.forget'),
      )
      forget.addEventListener('click', () => void run({ type: 'key', value: null }))
      control.append(forget)
    }
    const site = presets[preset].keyPage
    const description = site
      ? t('hub.ai.key.description', { site })
      : t('hub.ai.key.descriptionCustom')
    const row = line(t('hub.ai.key.label'), description, control, note)
    report.setAttribute('data-key-error', '')
    row.querySelector('.row-text')?.append(report)
    return row
  }

  function modelRow(current: HubAssistant): HTMLElement {
    const preset = current.settings.preset
    const listId = uniqueId('models')
    const input = h('input', {
      type: 'text',
      class: 'field',
      autocomplete: 'off',
      spellcheck: 'false',
      list: listId,
      maxlength: '128',
      placeholder: presets[preset].defaultModel || 'llama3.3',
      'data-labelled': '',
      'data-focus': 'model',
    })
    input.value = current.settings.models[preset] ?? ''
    const list = h('datalist', { id: listId })
    list.append(...presets[preset].models.map((model) => h('option', { value: model })))
    const report = h('p', { class: 'error', role: 'alert', hidden: '' })
    const save = () => {
      if (input.value.trim() === (current.settings.models[preset] ?? '')) return
      void run({ type: 'change', change: { type: 'model', value: input.value } }).then((result) => {
        if (result.ok) return
        const message = el.querySelector('[data-model-error]')
        message?.replaceChildren(t('hub.ai.model.invalid'))
        message?.removeAttribute('hidden')
      })
    }
    input.addEventListener('change', save)
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') save()
    })
    const description =
      preset === 'custom'
        ? t('hub.ai.model.descriptionCustom')
        : t('hub.ai.model.description', { model: presets[preset].defaultModel })
    const row = line(t('hub.ai.model.label'), description, h('div', {}, input, list))
    report.setAttribute('data-model-error', '')
    row.querySelector('.row-text')?.append(report)
    return row
  }

  function baseUrlRow(current: HubAssistant): HTMLElement {
    const input = h('input', {
      type: 'url',
      class: 'field wide',
      autocomplete: 'off',
      spellcheck: 'false',
      maxlength: '300',
      placeholder: 'http://localhost:11434/v1',
      'data-labelled': '',
      'data-focus': 'baseUrl',
    })
    input.value = current.settings.customBaseUrl
    const report = h('p', { class: 'error', role: 'alert', hidden: '' })
    const save = () => {
      if (input.value.trim() === current.settings.customBaseUrl) return
      void run({ type: 'change', change: { type: 'baseUrl', value: input.value.trim() } }).then(
        (result) => {
          if (result.ok) return
          const reason = ['insecure', 'credentials'].includes(result.reason)
            ? result.reason
            : 'invalid'
          const message = el.querySelector('[data-url-error]')
          message?.replaceChildren(t(`hub.ai.baseUrl.${reason}` as MessageKey))
          message?.removeAttribute('hidden')
        },
      )
    }
    input.addEventListener('change', save)
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') save()
    })
    const row = line(t('hub.ai.baseUrl.label'), t('hub.ai.baseUrl.description'), input)
    report.setAttribute('data-url-error', '')
    row.querySelector('.row-text')?.append(report)
    return row
  }

  function testRow(current: HubAssistant): HTMLElement {
    const preset = current.settings.preset
    const button = h(
      'button',
      { type: 'button', class: 'button', 'data-focus': 'test' },
      testing ? t('hub.ai.test.running') : t('hub.ai.test.button'),
    )
    button.disabled = testing || !current.keys[preset]
    button.addEventListener('click', () => {
      testing = true
      test = undefined
      render()
      void bridge()
        .runAssistantCommand({ type: 'test' })
        .then((result) => {
          testing = false
          const model = modelFor(current.settings)
          test =
            result.ok && result.test
              ? { preset, ...testText(result.test, model) }
              : { preset, text: t('hub.error.failed'), ok: false }
          render()
          el.querySelector<HTMLElement>('[data-focus="test"]')?.focus()
        })
    })
    const shown = test?.preset === preset ? test : undefined
    const note = shown ? { text: shown.text, error: !shown.ok } : undefined
    return line(t('hub.ai.test.label'), t('hub.ai.test.description'), button, note)
  }

  function conversationsCard(current: HubAssistant): HTMLElement {
    const clear = h(
      'button',
      { type: 'button', class: 'button danger', 'data-focus': 'clear' },
      t('hub.ai.conversations.clear'),
    )
    clear.disabled = current.conversations === 0
    clear.addEventListener('click', () => {
      if (window.confirm(t('hub.ai.conversations.confirm'))) {
        void run({ type: 'clearConversations' })
      }
    })
    return h(
      'section',
      { class: 'card' },
      h('h2', {}, t('hub.ai.conversations.title')),
      line(t('hub.ai.conversations.count', { count: current.conversations }), undefined, clear),
    )
  }

  // Tools Kopo uses without asking, each with a button to ask again.
  function allowedCard(current: HubAssistant): HTMLElement {
    const rows = current.alwaysAllowed.map((tool) => {
      const button = h(
        'button',
        { type: 'button', class: 'button', 'data-focus': `forget:${tool.key}` },
        t('hub.ai.allowed.forget'),
      )
      button.addEventListener('click', () => {
        void run({ type: 'change', change: { type: 'forgetAllow', value: tool.key } })
      })
      return line(tool.title, tool.plugin || undefined, button)
    })
    return h(
      'section',
      { class: 'card' },
      h('h2', {}, t('hub.ai.allowed.title')),
      rows.length > 0
        ? h('div', { class: 'stack' }, ...rows)
        : h('p', { class: 'note' }, t('hub.ai.allowed.none')),
    )
  }

  function render(): void {
    if (!data) return
    const current = data
    const focused = (document.activeElement as HTMLElement | null)?.dataset['focus']
    const provider = h(
      'section',
      { class: 'card' },
      h('h2', {}, t('hub.ai.provider.title')),
      h(
        'div',
        { class: 'stack' },
        providerRow(current),
        current.settings.preset === 'custom' ? baseUrlRow(current) : undefined,
        keyRow(current),
        modelRow(current),
        testRow(current),
      ),
    )
    body.replaceChildren(
      h('section', { class: 'card' }, h('div', { class: 'stack' }, switchRow(current))),
      provider,
      voiceCard(current),
      listenCard(current),
      shortcut.el,
      allowedCard(current),
      conversationsCard(current),
    )
    if (focused) el.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus()
  }

  async function load(): Promise<void> {
    data = await bridge().getAssistant()
    render()
  }

  const shortcut = section('', [
    row({
      label: t('hub.ai.shortcut.label'),
      description: t('hub.ai.shortcut.description'),
      control: (labelId, report) => shortcutField(ctx, 'chatShortcut', labelId, report),
    }),
  ])

  const talkShortcut = row({
    label: t('hub.ai.listen.shortcut.label'),
    description: t('hub.ai.listen.shortcut.description'),
    control: (labelId, report) => shortcutField(ctx, 'listenShortcut', labelId, report),
  })

  const heading = h('h1', { tabindex: '-1' }, t('hub.ai.title'))
  const el = h(
    'div',
    { class: 'page' },
    heading,
    h(
      'div',
      { class: 'page-intro' },
      h('p', {}, t('hub.ai.intro'), h('br'), h('span', { class: 'later' }, t('hub.ai.later'))),
    ),
    body,
  )
  reloadPage = () => {
    if (el.isConnected) void load()
  }
  if (!listening) {
    listening = true
    bridge().onAssistantChanged(() => reloadPage?.())
  }
  void load()
  return {
    el,
    update(state) {
      shortcut.update(state)
      talkShortcut.update(state)
    },
  }
}
