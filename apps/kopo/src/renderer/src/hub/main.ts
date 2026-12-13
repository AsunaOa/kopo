// Kopo Hub renderer: a sidebar with the pages, and the current page. All it
// does is show the state the main process sends and ask for changes, which
// the main process checks.

import type { HubState } from '../../../shared/hub'
import { createTranslator, type Locale, type MessageKey } from '../../../shared/i18n'
import type { SkinSetting } from '../../../shared/settings'
import type { HubContext, View } from './controls'
import { h } from './dom'
import { buildPage, pageIds, readyPages, type PageId } from './pages'
import { skinPreview } from './skin-preview'

const bridge = window.kopoHub

const pageNames: Record<PageId, MessageKey> = {
  general: 'hub.nav.general',
  appearance: 'hub.nav.appearance',
  plugins: 'hub.nav.plugins',
  ai: 'hub.nav.ai',
}

let state: HubState | undefined
let pageId: PageId = 'general'
// What the shell and the page were built for; a change rebuilds them.
let builtFor: { locale: Locale; page: PageId } | undefined
let builtSkin: SkinSetting | undefined
let current: View | undefined

const mascot = h('div', { class: 'mascot' })
const nav = h('nav', { class: 'nav' })
const version = h('p', { class: 'version' })
const brand = h('p', { class: 'brand' })
const main = h('main', { class: 'content' })
document.body.append(h('aside', { class: 'sidebar' }, mascot, brand, nav, version), main)

const context = (locale: Locale): HubContext => ({
  t: createTranslator(locale),
  change: (key, value) => bridge.change(key, value),
})

function buildShell(ctx: HubContext): void {
  const { t } = ctx
  document.documentElement.lang = builtFor?.locale ?? 'en'
  brand.textContent = t('hub.title')
  nav.setAttribute('aria-label', t('hub.nav.label'))
  nav.replaceChildren(
    ...pageIds.map((id) => {
      const ready = readyPages.includes(id)
      const button = h(
        'button',
        { type: 'button', class: 'nav-item' },
        h('span', {}, t(pageNames[id])),
        ready ? undefined : h('span', { class: 'soon' }, t('hub.nav.soon')),
      )
      if (id === pageId) button.setAttribute('aria-current', 'page')
      button.disabled = !ready
      button.addEventListener('click', () => show(id))
      return button
    }),
  )
}

function render(): void {
  if (!state) return
  const ctx = context(state.locale)
  if (builtFor?.locale !== state.locale || builtFor.page !== pageId) {
    const focusPage = builtFor !== undefined && builtFor.page !== pageId
    builtFor = { locale: state.locale, page: pageId }
    buildShell(ctx)
    current = buildPage(pageId, ctx)
    main.replaceChildren(current.el)
    if (focusPage) current.el.querySelector('h1')?.focus()
  }
  if (builtSkin !== state.settings.skin) {
    builtSkin = state.settings.skin
    mascot.replaceChildren(skinPreview(builtSkin, 96, 88))
  }
  version.textContent = ctx.t('hub.version', { version: state.version })
  current?.update(state)
}

function show(id: PageId): void {
  pageId = id
  render()
}

bridge.onShowPage((id) => show(id))
bridge.onState((next) => {
  state = next
  render()
})
void bridge.getState().then((initial) => {
  state ??= initial
  render()
})
