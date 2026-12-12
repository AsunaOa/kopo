// A plugin's settings screen, built from `contributes.settings` in its
// manifest: a switch, a text field, a number field, a list or a secret. Plugin
// authors write no settings UI. Labels and descriptions come from the
// manifest, in the plugin's own language.

import type { HubPlugin, HubPluginSetting, PluginCommand } from '../../../shared/hub'
import type { Translate } from '../../../shared/i18n'
import { h, uniqueId } from './dom'
import { readNumber } from './setting-input'

type Send = (command: PluginCommand) => unknown

export function settingsBlock(
  plugin: HubPlugin,
  t: Translate,
  send: Send,
  open: Set<string>,
): HTMLElement | undefined {
  if (plugin.settings.length === 0) return undefined
  const details = h(
    'details',
    { class: 'plugin-settings' },
    h('summary', { 'data-focus': `settings:${plugin.id}` }, t('plugins.settings')),
    ...plugin.settings.map((setting) => settingRow(plugin.id, setting, t, send)),
  )
  details.open = open.has(plugin.id)
  details.addEventListener('toggle', () => {
    if (details.open) open.add(plugin.id)
    else open.delete(plugin.id)
  })
  return details
}

function settingRow(id: string, setting: HubPluginSetting, t: Translate, send: Send): HTMLElement {
  const { definition } = setting
  const labelId = uniqueId('setting')
  const error = h('p', { class: 'error', role: 'alert', hidden: '' })
  const report = (message?: string): void => {
    error.textContent = message ?? ''
    error.hidden = !message
  }
  const focus = `setting:${id}:${definition.key}`
  const control = h('div', { class: 'row-control setting-control' })
  const note = h('p', { class: 'note', hidden: '' })
  const setNote = (text?: string): void => {
    note.textContent = text ?? ''
    note.hidden = !text
  }
  const save = (value: boolean | number | string) =>
    send({ type: 'setting', id, key: definition.key, value })

  if ('saved' in setting) {
    // A secret: never shown, only replaced or forgotten.
    const input = h('input', {
      type: 'password',
      class: 'field',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: t('plugins.secret.placeholder'),
      'aria-labelledby': labelId,
      'data-focus': focus,
    })
    const store = h('button', { type: 'button', class: 'button small' }, t('plugins.secret.save'))
    store.addEventListener('click', () => {
      if (input.value === '') return
      const value = input.value
      input.value = ''
      send({ type: 'secret', id, key: definition.key, value })
    })
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') store.click()
    })
    control.append(input, store)
    if (setting.saved) {
      const forget = h(
        'button',
        { type: 'button', class: 'button small danger' },
        t('plugins.secret.forget'),
      )
      forget.addEventListener('click', () =>
        send({ type: 'secret', id, key: definition.key, value: null }),
      )
      control.append(forget)
    }
    setNote(setting.saved ? t('plugins.secret.saved') : t('plugins.secret.notSaved'))
  } else {
    switch (definition.type) {
      case 'boolean': {
        const on = setting.value === true
        const button = h(
          'button',
          {
            type: 'button',
            role: 'switch',
            class: 'switch',
            'aria-checked': String(on),
            'aria-labelledby': labelId,
            'data-focus': focus,
          },
          h('span', { class: 'switch-knob' }),
        )
        button.addEventListener('click', () => save(!on))
        control.append(button)
        break
      }
      case 'string': {
        const input = h('input', {
          type: 'text',
          class: 'field',
          maxlength: '10000',
          'aria-labelledby': labelId,
          'data-focus': focus,
        })
        input.value = String(setting.value)
        input.addEventListener('change', () => save(input.value))
        control.append(input)
        break
      }
      case 'number': {
        const { min, max } = definition
        const input = h('input', {
          type: 'text',
          inputmode: 'decimal',
          class: 'field number',
          'aria-labelledby': labelId,
          'data-focus': focus,
        })
        input.value = String(setting.value)
        input.addEventListener('change', () => {
          const read = readNumber(input.value, min, max)
          if (read.ok) {
            report()
            save(read.value)
          } else {
            report(
              read.problem === 'invalid' ? t('plugins.number.invalid') : rangeText(t, min, max),
            )
          }
        })
        control.append(input)
        setNote(rangeText(t, min, max))
        break
      }
      case 'select': {
        const select = h('select', {
          class: 'field',
          'aria-labelledby': labelId,
          'data-focus': focus,
        })
        for (const option of definition.options) {
          select.append(h('option', { value: option.value }, option.label))
        }
        select.value = String(setting.value)
        select.addEventListener('change', () => save(select.value))
        control.append(select)
        break
      }
    }
  }

  return h(
    'div',
    { class: 'row setting' },
    h(
      'div',
      { class: 'row-text' },
      h('p', { class: 'row-label', id: labelId }, definition.label),
      definition.description
        ? h('p', { class: 'row-description' }, definition.description)
        : undefined,
      note,
      error,
    ),
    control,
  )
}

function rangeText(t: Translate, min?: number, max?: number): string | undefined {
  if (min !== undefined && max !== undefined) return t('plugins.number.range', { min, max })
  if (min !== undefined) return t('plugins.number.min', { min })
  if (max !== undefined) return t('plugins.number.max', { max })
  return undefined
}
