// The Hub's controls. Each is built once per page and updated from the
// state the main process sends, so focus and animations survive changes.

import type { HubChangeResult, HubState } from '../../../shared/hub'
import type { MessageKey, Translate } from '../../../shared/i18n'
import type { AppSettings, SettingKey } from '../../../shared/settings'
import { h, uniqueId } from './dom'

export interface View {
  el: HTMLElement
  update(state: HubState): void
}

export interface HubContext {
  t: Translate
  change(key: SettingKey, value: unknown): Promise<HubChangeResult>
}

// Text for a refused change, or undefined when it went through.
export function changeError(t: Translate, result: HubChangeResult): string | undefined {
  if (result.ok) return undefined
  const keys: Record<typeof result.reason, MessageKey> = {
    invalid: 'hub.error.invalid',
    sameShortcut: 'hub.shortcut.same',
    failed: 'hub.error.failed',
  }
  return t(keys[result.reason])
}

export function group(views: View[]): View {
  return {
    el: h('div', { class: 'stack' }, ...views.map((view) => view.el)),
    update: (state) => views.forEach((view) => view.update(state)),
  }
}

// A card of settings, with a heading unless `title` is empty.
export function section(title: string, views: View[]): View {
  const inner = group(views)
  return {
    el: h('section', { class: 'card' }, title ? h('h2', {}, title) : undefined, inner.el),
    update: inner.update,
  }
}

export interface RowOptions {
  label: string
  description?: string
  // Shown under the description when it returns text.
  note?(state: HubState): string | undefined
  control(labelId: string, report: (message: string | undefined) => void): View
}

// A setting: its name and description on the left, the control on the right,
// and a line for problems under them.
export function row(options: RowOptions): View {
  const labelId = uniqueId('label')
  const note = h('p', { class: 'note', hidden: '' })
  const error = h('p', { class: 'error', role: 'alert', hidden: '' })
  const report = (message: string | undefined): void => {
    error.textContent = message ?? ''
    error.hidden = !message
  }
  const control = options.control(labelId, report)
  const el = h(
    'div',
    { class: 'row' },
    h(
      'div',
      { class: 'row-text' },
      h('p', { class: 'row-label', id: labelId }, options.label),
      options.description ? h('p', { class: 'row-description' }, options.description) : undefined,
      note,
      error,
    ),
    h('div', { class: 'row-control' }, control.el),
  )
  return {
    el,
    update(state) {
      const text = options.note?.(state)
      note.textContent = text ?? ''
      note.hidden = !text
      control.update(state)
    },
  }
}

export interface ChoiceOption<T extends string> {
  value: T
  label: string
}

// A row of buttons, one of them picked. Arrow keys move between them.
export function choice<K extends SettingKey, T extends AppSettings[K] & string>(
  ctx: HubContext,
  key: K,
  options: ChoiceOption<T>[],
  labelId: string,
  report: (message: string | undefined) => void,
): View {
  const buttons = options.map((option) => {
    const button = h('button', { type: 'button', role: 'radio', class: 'choice' }, option.label)
    button.addEventListener('click', () => {
      void ctx.change(key, option.value).then((result) => report(changeError(ctx.t, result)))
    })
    return button
  })
  const el = h('div', { class: 'choices', role: 'radiogroup', 'aria-labelledby': labelId })
  el.append(...buttons)
  el.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = buttons[(current + step + buttons.length) % buttons.length]
    next?.focus()
    next?.click()
  })
  return {
    el,
    update(state) {
      options.forEach((option, i) => {
        const picked = state.settings[key] === option.value
        const button = buttons[i]
        if (!button) return
        button.setAttribute('aria-checked', String(picked))
        // Only the picked one is in the tab order, like native radio buttons.
        button.tabIndex = picked ? 0 : -1
      })
    },
  }
}

type BooleanKey = { [K in SettingKey]: AppSettings[K] extends boolean ? K : never }[SettingKey]

// An on/off switch.
export function toggle(
  ctx: HubContext,
  key: BooleanKey,
  labelId: string,
  report: (message: string | undefined) => void,
  disabled?: (state: HubState) => boolean,
): View {
  const button = h(
    'button',
    { type: 'button', role: 'switch', class: 'switch', 'aria-labelledby': labelId },
    h('span', { class: 'switch-knob' }),
  )
  let on = false
  button.addEventListener('click', () => {
    void ctx.change(key, !on).then((result) => report(changeError(ctx.t, result)))
  })
  return {
    el: button,
    update(state) {
      on = state.settings[key]
      button.setAttribute('aria-checked', String(on))
      button.disabled = disabled?.(state) ?? false
    },
  }
}
