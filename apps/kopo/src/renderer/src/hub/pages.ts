// The Hub's pages.

import type { MessageKey } from '../../../shared/i18n'
import { kopoSizes, skinIds, type SkinSetting } from '../../../shared/settings'
import { changeError, choice, row, section, toggle, type HubContext, type View } from './controls'
import { h } from './dom'
import { aiPage } from './ai-page'
import { pluginsPage } from './plugins-page'
import { shortcutField } from './shortcut-field'
import { skinPreview } from './skin-preview'

export const pageIds = ['general', 'appearance', 'plugins', 'ai'] as const
export type PageId = (typeof pageIds)[number]

// Pages that exist in this version.
export const readyPages: readonly PageId[] = ['general', 'appearance', 'plugins', 'ai']

export function buildPage(id: PageId, ctx: HubContext): View {
  if (id === 'plugins') return pluginsPage(ctx)
  if (id === 'ai') return aiPage(ctx)
  return id === 'appearance' ? appearance(ctx) : general(ctx)
}

function general(ctx: HubContext): View {
  const { t } = ctx
  return page(t('hub.general.title'), [
    section('', [
      row({
        label: t('hub.language.label'),
        control: (labelId, report) =>
          choice(
            ctx,
            'language',
            [
              { value: 'system', label: t('hub.language.system') },
              // Each language is named in itself.
              { value: 'en', label: 'English' },
              { value: 'fr', label: 'Français' },
            ],
            labelId,
            report,
          ),
      }),
      row({
        label: t('hub.startup.label'),
        note: (state) => (state.launchAtStartupAvailable ? undefined : t('hub.startup.devOnly')),
        control: (labelId, report) => toggle(ctx, 'launchAtStartup', labelId, report),
      }),
      row({
        label: t('hub.activity.label'),
        description: t('hub.activity.description'),
        note: (state) => (state.activityHookAvailable ? undefined : t('hub.activity.unavailable')),
        control: (labelId, report) =>
          toggle(ctx, 'keyboardActivity', labelId, report, (state) => !state.activityHookAvailable),
      }),
    ]),
    section(t('hub.shortcuts.title'), [
      row({
        label: t('hub.shortcut.menu'),
        control: (labelId, report) => shortcutField(ctx, 'menuShortcut', labelId, report),
      }),
      row({
        label: t('hub.shortcut.hub'),
        control: (labelId, report) => shortcutField(ctx, 'hubShortcut', labelId, report),
      }),
    ]),
    section(t('hub.menu.title'), [
      row({
        label: t('hub.closeMode.label'),
        description: t('hub.closeMode.hint'),
        control: (labelId, report) =>
          choice(
            ctx,
            'menuCloseMode',
            [
              { value: 'auto', label: t('hub.closeMode.auto') },
              { value: 'sticky', label: t('hub.closeMode.sticky') },
            ],
            labelId,
            report,
          ),
      }),
    ]),
  ])
}

const skinNames: Record<SkinSetting, MessageKey> = {
  'kopo.pixel': 'hub.skin.kopo.pixel',
  'kopo.liquid': 'hub.skin.kopo.liquid',
  'kopo.default': 'hub.skin.kopo.default',
}

const sizeNames = {
  small: 'hub.size.small',
  normal: 'hub.size.normal',
  large: 'hub.size.large',
} as const satisfies Record<(typeof kopoSizes)[number], MessageKey>

function skinPicker(ctx: HubContext): View {
  const { t } = ctx
  const labelId = 'skin-label'
  const error = h('p', { class: 'error', role: 'alert', hidden: '' })
  const cards = skinIds.map((id) => {
    const card = h(
      'button',
      { type: 'button', role: 'radio', class: 'skin' },
      skinPreview(id, 132, 112),
      h('span', { class: 'skin-name' }, t(skinNames[id])),
    )
    card.addEventListener('click', () => {
      void ctx.change('skin', id).then((result) => {
        const message = changeError(t, result)
        error.textContent = message ?? ''
        error.hidden = !message
      })
    })
    return card
  })
  const grid = h('div', { class: 'skins', role: 'radiogroup', 'aria-labelledby': labelId })
  grid.append(...cards)
  grid.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const current = cards.indexOf(document.activeElement as HTMLButtonElement)
    const next = cards[(current + step + cards.length) % cards.length]
    next?.focus()
    next?.click()
  })
  return {
    el: h(
      'div',
      { class: 'skin-picker' },
      h('p', { class: 'row-label', id: labelId }, t('hub.skin.label')),
      grid,
      error,
    ),
    update(state) {
      skinIds.forEach((id, i) => {
        const card = cards[i]
        if (!card) return
        const picked = state.settings.skin === id
        card.setAttribute('aria-checked', String(picked))
        card.tabIndex = picked ? 0 : -1
      })
    },
  }
}

function appearance(ctx: HubContext): View {
  const { t } = ctx
  return page(t('hub.appearance.title'), [
    section('', [
      skinPicker(ctx),
      row({
        label: t('hub.size.label'),
        control: (labelId, report) =>
          choice(
            ctx,
            'size',
            kopoSizes.map((size) => ({ value: size, label: t(sizeNames[size]) })),
            labelId,
            report,
          ),
      }),
      row({
        label: t('hub.walks.label'),
        description: t('hub.walks.description'),
        control: (labelId, report) => toggle(ctx, 'walks', labelId, report),
      }),
    ]),
  ])
}

function page(title: string, sections: View[]): View {
  const heading = h('h1', { tabindex: '-1' }, title)
  return {
    el: h('div', { class: 'page' }, heading, ...sections.map((s) => s.el)),
    update: (state) => sections.forEach((s) => s.update(state)),
  }
}
