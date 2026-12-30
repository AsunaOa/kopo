// A global shortcut setting: shows the keys, records a new shortcut from the
// next key press, turns it off or back to the default, and says clearly when
// Kopo could not register it.

import type { HubState } from '../../../shared/hub'
import { captureShortcut, defaultSettings, type CaptureResult } from '../../../shared/settings'
import type { MessageKey, Translate } from '../../../shared/i18n'
import { changeError, type HubContext, type View } from './controls'
import { h } from './dom'

// The keys of a shortcut, named in the Hub's language ("Maj", "Espace").
export function shortcutKeys(t: Translate, value: string): string[] {
  return value.split('+').map((part) => {
    const key = `key.${part}` as MessageKey
    const text = t(key)
    return text === key ? part : text
  })
}

export type ShortcutKey = 'menuShortcut' | 'hubShortcut' | 'chatShortcut' | 'listenShortcut'

// Only one field records at a time.
let stopRecording: (() => void) | undefined

export function shortcutField(
  ctx: HubContext,
  key: ShortcutKey,
  labelId: string,
  report: (message: string | undefined) => void,
): View {
  const { t } = ctx
  const status = (
    {
      menuShortcut: 'menu',
      hubShortcut: 'hub',
      chatShortcut: 'chat',
      listenShortcut: 'listen',
    } as const
  )[key]
  const keys = h('span', { class: 'keys', 'aria-labelledby': labelId, role: 'status' })
  const change = h('button', { type: 'button', class: 'button' }, t('hub.shortcut.change'))
  const off = h('button', { type: 'button', class: 'button' }, t('hub.shortcut.turnOff'))
  const reset = h('button', { type: 'button', class: 'button' }, t('hub.shortcut.default'))
  const el = h(
    'div',
    { class: 'shortcut' },
    keys,
    h('div', { class: 'buttons' }, change, off, reset),
  )

  let value = ''
  let taken = false
  let recording = false
  let showingTaken = false

  function showKeys(): void {
    keys.replaceChildren()
    keys.classList.toggle('recording', recording)
    keys.classList.toggle('taken', taken && !recording)
    if (recording) {
      keys.append(h('span', { class: 'keys-hint' }, t('hub.shortcut.recording')))
    } else if (value === '') {
      keys.append(h('span', { class: 'keys-hint' }, t('hub.shortcut.off')))
    } else {
      for (const part of shortcutKeys(t, value)) keys.append(h('kbd', {}, part))
    }
  }

  function save(next: string): void {
    void ctx.change(key, next).then((result) => {
      report(changeError(t, result))
    })
  }

  function onKey(event: KeyboardEvent): void {
    event.preventDefault()
    event.stopPropagation()
    const result: CaptureResult = captureShortcut(event)
    switch (result.kind) {
      case 'waiting':
        return
      case 'cancel':
        stop()
        return
      case 'needsModifier':
        report(t('hub.shortcut.needsModifier'))
        return
      case 'unsupported':
        report(t('hub.shortcut.unsupported'))
        return
      case 'shortcut':
        stop()
        save(result.value)
    }
  }

  function stop(): void {
    if (!recording) return
    recording = false
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('blur', stop)
    window.kopoHub.setCapturing(false)
    stopRecording = undefined
    showKeys()
    change.focus()
  }

  change.addEventListener('click', () => {
    if (recording) {
      stop()
      return
    }
    stopRecording?.()
    recording = true
    stopRecording = stop
    report(undefined)
    // The current shortcuts are let go meanwhile, so their keys reach this page.
    window.kopoHub.setCapturing(true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', stop)
    showKeys()
  })
  off.addEventListener('click', () => save(''))
  reset.addEventListener('click', () => save(defaultSettings[key]))

  return {
    el,
    update(state: HubState) {
      value = state.settings[key]
      taken = state.shortcuts[status] === 'taken'
      off.disabled = value === ''
      reset.disabled = value === defaultSettings[key]
      showKeys()
      if (taken && !recording) {
        report(t('hub.shortcut.taken', { shortcut: shortcutKeys(t, value).join(' + ') }))
        showingTaken = true
      } else if (showingTaken) {
        report(undefined)
        showingTaken = false
      }
    },
  }
}
