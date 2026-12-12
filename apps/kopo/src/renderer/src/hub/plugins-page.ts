// The Plugins page: installed plugins (enable, permissions, remove), the
// pinned actions of the arc menu, folders that could not be loaded, and the
// consent dialog before a plugin that does not ship with Kopo is enabled.
// It reads the plugins from the core and asks for every change; the core
// checks each one.

import type {
  HubPlugin,
  HubPluginAction,
  HubPlugins,
  PluginCommand,
  PluginCommandResult,
} from '../../../shared/hub'
import type { Translate } from '../../../shared/i18n'
import { maxPinned, movePinned, togglePinned } from '../../../shared/pins'
import { problemLines } from '../../../shared/plugin-problem'
import type { HubContext, View } from './controls'
import { h } from './dom'
import { settingsBlock } from './plugin-settings'

const bridge = () => window.kopoHub

// The page on screen reloads when the core says plugins changed. One listener
// for the whole Hub, since the page is rebuilt on each visit.
let reloadPage: (() => void) | undefined
let listening = false

export function permissionText(name: string, t: Translate): string {
  if (name.startsWith('network:')) return t('permission.network', { host: name.slice(8) })
  switch (name) {
    case 'notifications':
      return t('permission.notifications')
    case 'clipboard.read':
      return t('permission.clipboard.read')
    case 'clipboard.write':
      return t('permission.clipboard.write')
    default:
      return name
  }
}

function resultText(result: PluginCommandResult, t: Translate): string[] {
  if (result.ok || result.reason === 'cancelled') return []
  switch (result.reason) {
    case 'exists':
      return [t('plugins.result.exists', { id: result.id ?? '' })]
    case 'tooBig':
      return [t('plugins.result.tooBig')]
    case 'alreadyHere':
      return [t('plugins.result.alreadyHere')]
    case 'problem':
      return [
        t('plugins.result.problem'),
        ...(result.problem ? problemLines(result.problem, t) : []),
      ]
    case 'invalid':
      return [t('plugins.result.invalid')]
    case 'failed':
      return [t('plugins.result.failed')]
    case 'noSecureStorage':
      return [t('plugins.result.noSecureStorage')]
  }
}

function icon(src: string, size = 28): HTMLElement {
  const box = h('span', { class: 'plugin-icon', 'aria-hidden': 'true' })
  box.style.width = box.style.height = `${size}px`
  // Only data: URLs from the core; the page's CSP allows nothing else.
  if (src.startsWith('data:image/')) box.append(h('img', { src, alt: '' }))
  return box
}

export function pluginsPage(ctx: HubContext): View {
  const { t } = ctx
  let data: HubPlugins | undefined
  // Plugins whose settings are unfolded, kept across redraws.
  const openSettings = new Set<string>()

  const message = h('div', { class: 'error', role: 'alert', hidden: '' })
  const install = h('button', { type: 'button', class: 'button primary' }, t('plugins.install'))
  const list = h('div', { class: 'plugin-list' })
  const menu = h('section', { class: 'card' })
  const problems = h('section', { class: 'card', hidden: '' })
  const dialog = h('dialog', { class: 'dialog' })
  const el = h(
    'div',
    { class: 'page' },
    h('h1', { tabindex: '-1' }, t('plugins.title')),
    h('div', { class: 'page-intro' }, h('p', {}, t('plugins.intro')), install),
    message,
    list,
    menu,
    problems,
    dialog,
  )

  function showMessage(lines: string[]): void {
    message.replaceChildren(...lines.map((line) => h('p', {}, line)))
    message.hidden = lines.length === 0
  }

  async function send(command: PluginCommand): Promise<PluginCommandResult> {
    const result = await bridge().runPluginCommand(command)
    showMessage(resultText(result, t))
    return result
  }

  // Re-reads the plugins and redraws, keeping the focus on the same control.
  async function load(): Promise<void> {
    data = await bridge().getPlugins()
    const focused = (document.activeElement as HTMLElement | null)?.dataset['focus']
    render()
    if (focused) el.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus()
  }

  function render(): void {
    if (!data) return
    list.replaceChildren(...data.plugins.map(pluginCard))
    renderMenu(data)
    renderProblems(data)
  }

  function pluginCard(plugin: HubPlugin): HTMLElement {
    const toggle = h(
      'button',
      {
        type: 'button',
        role: 'switch',
        class: 'switch',
        'aria-checked': String(plugin.enabled),
        'aria-label': t('plugins.enable', { name: plugin.name }),
        'data-focus': `enable:${plugin.id}`,
      },
      h('span', { class: 'switch-knob' }),
    )
    toggle.addEventListener('click', () => {
      if (plugin.enabled) void send({ type: 'disable', id: plugin.id })
      else if (plugin.builtIn) {
        // Comes with Kopo: back on with what it had.
        const granted = plugin.permissions.filter((p) => p.granted).map((p) => p.name)
        void send({ type: 'enable', id: plugin.id, granted })
      } else askConsent(plugin)
    })

    const meta = [
      t('plugins.version', { version: plugin.version }),
      plugin.author ? t('plugins.by', { author: plugin.author }) : undefined,
    ]
      .filter(Boolean)
      .join(' · ')

    const permissions = h('div', { class: 'permissions' })
    if (plugin.permissions.length === 0) {
      permissions.append(h('p', { class: 'row-description' }, t('plugins.noPermission')))
    } else {
      permissions.append(h('p', { class: 'small-title' }, t('plugins.permissions')))
      for (const permission of plugin.permissions) {
        const box = h('input', {
          type: 'checkbox',
          'data-focus': `grant:${plugin.id}:${permission.name}`,
        })
        box.checked = permission.granted
        box.addEventListener('change', () => {
          void send({
            type: 'grant',
            id: plugin.id,
            permission: permission.name,
            granted: box.checked,
          })
        })
        permissions.append(h('label', { class: 'check' }, box, permissionText(permission.name, t)))
      }
    }

    const footer = h('div', { class: 'plugin-footer' })
    footer.append(
      h(
        'span',
        { class: 'plugin-actions' },
        ...plugin.actions.map((action) => icon(action.icon, 22)),
      ),
    )
    if (!plugin.builtIn) {
      const remove = h(
        'button',
        { type: 'button', class: 'button danger', 'data-focus': `remove:${plugin.id}` },
        t('plugins.remove'),
      )
      remove.addEventListener('click', () => confirmRemove(plugin))
      footer.append(remove)
    }

    return h(
      'article',
      { class: `card plugin${plugin.enabled ? '' : ' off'}` },
      h(
        'div',
        { class: 'plugin-head' },
        icon(plugin.actions[0]?.icon ?? '', 36),
        h(
          'div',
          { class: 'plugin-text' },
          h(
            'p',
            { class: 'row-label' },
            plugin.name,
            plugin.builtIn ? h('span', { class: 'tag' }, t('plugins.builtIn')) : undefined,
          ),
          h('p', { class: 'row-description' }, meta),
          plugin.description ? h('p', {}, plugin.description) : undefined,
        ),
        toggle,
      ),
      permissions,
      settingsBlock(plugin, t, (command) => void send(command), openSettings),
      footer,
    )
  }

  function renderMenu(view: HubPlugins): void {
    const owners = new Map<string, string>()
    const actions = new Map<string, HubPluginAction>()
    for (const plugin of view.plugins) {
      if (!plugin.enabled) continue
      for (const action of plugin.actions) {
        actions.set(action.key, action)
        owners.set(action.key, plugin.name)
      }
    }
    const pinned = view.pinned.filter((key) => actions.has(key))
    const others = [...actions.keys()].filter((key) => !pinned.includes(key))
    const full = pinned.length >= maxPinned

    const line = (key: string, controls: HTMLElement[]): HTMLElement => {
      const action = actions.get(key)!
      return h(
        'li',
        { class: 'menu-line' },
        icon(action.icon, 24),
        h(
          'span',
          { class: 'menu-title' },
          action.title,
          h('span', { class: 'row-description' }, ` · ${owners.get(key) ?? ''}`),
        ),
        h('span', { class: 'buttons' }, ...controls),
      )
    }
    const button = (
      label: string,
      focus: string,
      run: () => void,
      disabled = false,
      ariaLabel?: string,
    ) => {
      const b = h(
        'button',
        { type: 'button', class: 'button small', 'data-focus': focus, 'aria-label': ariaLabel },
        label,
      )
      b.disabled = disabled
      b.addEventListener('click', run)
      return b
    }
    const pin = (keys: string[]) => void send({ type: 'pin', keys })

    menu.replaceChildren(
      h('h2', {}, t('plugins.menu.title')),
      h('p', { class: 'row-description' }, t('plugins.menu.intro', { max: maxPinned })),
    )
    if (actions.size === 0) {
      menu.append(h('p', {}, t('plugins.menu.empty')))
      return
    }
    menu.append(h('p', { class: 'small-title' }, t('plugins.menu.pinned')))
    if (pinned.length === 0) {
      menu.append(h('p', { class: 'row-description' }, t('plugins.menu.nonePinned')))
    } else {
      menu.append(
        h(
          'ol',
          { class: 'menu-list' },
          ...pinned.map((key, i) => {
            const title = actions.get(key)!.title
            return line(key, [
              button(
                '↑',
                `up:${key}`,
                () => pin(movePinned(pinned, key, -1)),
                i === 0,
                t('plugins.menu.up', { title }),
              ),
              button(
                '↓',
                `down:${key}`,
                () => pin(movePinned(pinned, key, 1)),
                i === pinned.length - 1,
                t('plugins.menu.down', { title }),
              ),
              button(t('plugins.menu.unpin'), `unpin:${key}`, () => pin(togglePinned(pinned, key))),
            ])
          }),
        ),
      )
    }
    if (others.length > 0) {
      menu.append(h('p', { class: 'small-title' }, t('plugins.menu.others')))
      if (full) {
        menu.append(
          h('p', { class: 'row-description' }, t('plugins.menu.full', { max: maxPinned })),
        )
      }
      menu.append(
        h(
          'ul',
          { class: 'menu-list' },
          ...others.map((key) =>
            line(key, [
              button(
                t('plugins.menu.pin'),
                `pin:${key}`,
                () => pin(togglePinned(pinned, key)),
                full,
              ),
            ]),
          ),
        ),
      )
    }
  }

  function renderProblems(view: HubPlugins): void {
    problems.hidden = view.problems.length === 0
    problems.replaceChildren(
      h('h2', {}, t('plugins.problems.title')),
      ...view.problems.map((broken) => {
        const item = h(
          'div',
          { class: 'problem' },
          h('p', { class: 'row-label' }, broken.folder),
          ...problemLines(broken.problem, t).map((text) =>
            h('p', { class: 'row-description' }, text),
          ),
        )
        if (!broken.builtIn) {
          const remove = h(
            'button',
            { type: 'button', class: 'button danger small' },
            t('plugins.problems.removeFolder'),
          )
          remove.addEventListener('click', () => {
            void send({ type: 'removeFolder', folder: broken.folder })
          })
          item.append(remove)
        }
        return item
      }),
    )
  }

  function openDialog(content: (HTMLElement | undefined)[], focus?: HTMLElement): void {
    dialog.replaceChildren(...content.filter((node): node is HTMLElement => node !== undefined))
    dialog.showModal()
    focus?.focus()
  }

  function askConsent(plugin: HubPlugin): void {
    const boxes = plugin.permissions.map((permission) => {
      const box = h('input', { type: 'checkbox' })
      box.checked = true
      return { name: permission.name, box }
    })
    const enable = h(
      'button',
      { type: 'button', class: 'button primary' },
      t('plugins.consentEnable'),
    )
    const later = h('button', { type: 'button', class: 'button' }, t('plugins.consentLater'))
    enable.addEventListener('click', () => {
      const granted = boxes.filter(({ box }) => box.checked).map(({ name }) => name)
      dialog.close()
      void send({ type: 'enable', id: plugin.id, granted })
    })
    later.addEventListener('click', () => dialog.close())
    const from = plugin.author
      ? t('plugins.consentFrom', {
          name: plugin.name,
          version: plugin.version,
          author: plugin.author,
        })
      : t('plugins.consentFromNoAuthor', { name: plugin.name, version: plugin.version })
    openDialog(
      [
        h('h2', {}, t('plugins.consentTitle', { name: plugin.name })),
        h('p', {}, from),
        plugin.description ? h('p', { class: 'row-description' }, plugin.description) : undefined,
        boxes.length === 0
          ? h('p', {}, t('plugins.consentNone'))
          : h(
              'div',
              { class: 'permissions' },
              h('p', {}, t('plugins.consentPermissions')),
              ...boxes.map(({ name, box }) =>
                h('label', { class: 'check' }, box, permissionText(name, t)),
              ),
            ),
        h('p', { class: 'warning' }, t('plugins.consentWarning')),
        h('div', { class: 'dialog-buttons' }, later, enable),
      ],
      later,
    )
  }

  function confirmRemove(plugin: HubPlugin): void {
    const remove = h('button', { type: 'button', class: 'button danger' }, t('plugins.remove'))
    const cancel = h('button', { type: 'button', class: 'button' }, t('plugins.cancel'))
    remove.addEventListener('click', () => {
      dialog.close()
      void send({ type: 'remove', id: plugin.id })
    })
    cancel.addEventListener('click', () => dialog.close())
    openDialog(
      [
        h('h2', {}, t('plugins.removeTitle', { name: plugin.name })),
        h('p', {}, t('plugins.removeBody')),
        h('div', { class: 'dialog-buttons' }, cancel, remove),
      ],
      cancel,
    )
  }

  install.addEventListener('click', () => {
    void send({ type: 'install' }).then(async (result) => {
      if (!result.ok || !result.installed) return
      await load()
      const plugin = data?.plugins.find((p) => p.id === result.installed)
      // A new plugin starts disabled: ask right away.
      if (plugin) askConsent(plugin)
    })
  })

  reloadPage = () => {
    if (el.isConnected) void load()
  }
  if (!listening) {
    listening = true
    bridge().onPluginsChanged(() => reloadPage?.())
  }
  void load()

  return { el, update: () => undefined }
}
