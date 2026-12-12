// The Plugins page of the Hub, on the core side: what the page shows, and
// the commands it sends. Every command comes from a renderer, so its shape
// and every id, permission and key in it are checked against what the core
// knows before anything changes.

import { basename } from 'node:path'
import type {
  HubPlugin,
  HubPluginSetting,
  HubPlugins,
  PluginCommand,
  PluginCommandResult,
} from '../shared/hub'
import { topLevelActions } from '../shared/menu-actions'
import { checkPinned } from '../shared/pins'
import { ApiError } from './plugins/api/errors'
import type { SecretStore } from './plugins/api/secrets'
import { acceptsValue, defaultValue } from './plugins/api/settings'
import type { PluginHost, PluginInfo } from './plugins/host'
import { installPlugin, removePluginFolder } from './plugins/install'
import { acceptedPermissions } from './plugins/plugin-state'

const isText = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max

// The command, or undefined when it is not one. Ids and keys are checked
// later, against the plugins that exist.
export function parsePluginCommand(raw: unknown): PluginCommand | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const value = raw as Record<string, unknown>
  const textList = (list: unknown): list is string[] =>
    Array.isArray(list) && list.length <= 50 && list.every((item) => isText(item))
  switch (value['type']) {
    case 'enable':
      return isText(value['id']) && textList(value['granted'])
        ? { type: 'enable', id: value['id'], granted: value['granted'] }
        : undefined
    case 'disable':
    case 'remove':
      return isText(value['id']) ? { type: value['type'], id: value['id'] } : undefined
    case 'grant':
      return isText(value['id']) &&
        isText(value['permission']) &&
        typeof value['granted'] === 'boolean'
        ? {
            type: 'grant',
            id: value['id'],
            permission: value['permission'],
            granted: value['granted'],
          }
        : undefined
    case 'install':
      return { type: 'install' }
    case 'removeFolder':
      return isText(value['folder']) ? { type: 'removeFolder', folder: value['folder'] } : undefined
    case 'pin':
      return textList(value['keys']) ? { type: 'pin', keys: value['keys'] } : undefined
    case 'setting': {
      const setting = value['value']
      const ok =
        typeof setting === 'boolean' ||
        (typeof setting === 'number' && Number.isFinite(setting)) ||
        (typeof setting === 'string' && setting.length <= 10000)
      return isText(value['id']) && isText(value['key'], 64) && ok
        ? { type: 'setting', id: value['id'], key: value['key'], value: setting }
        : undefined
    }
    case 'secret': {
      const secret = value['value']
      const ok = secret === null || (typeof secret === 'string' && secret.length <= 65536)
      return isText(value['id']) && isText(value['key'], 64) && ok
        ? { type: 'secret', id: value['id'], key: value['key'], value: secret }
        : undefined
    }
    default:
      return undefined
  }
}

export interface HubPluginsOptions {
  host: PluginHost
  // userData/plugins: where plugins are installed, and the only place
  // anything is deleted from.
  pluginsDir: string
  // Asks the user for a folder. Undefined when they cancel.
  pickFolder(): Promise<string | undefined>
  // Deletes a removed plugin's data, settings and secrets.
  forgetData(id: string): Promise<void>
  secrets: Pick<SecretStore, 'has' | 'set' | 'remove'>
  // A setting or secret was saved: the page reads the plugins again.
  onChanged?(): void
}

export interface HubPluginsSide {
  view(): Promise<HubPlugins>
  run(raw: unknown): Promise<PluginCommandResult>
}

const invalid: PluginCommandResult = { ok: false, reason: 'invalid' }

export function createHubPlugins(options: HubPluginsOptions): HubPluginsSide {
  const { host } = options
  const find = (id: string): PluginInfo | undefined => host.list().find((p) => p.id === id)

  async function describe(info: PluginInfo): Promise<HubPlugin> {
    const icons = await host.icons(info.id)
    const values = await host.settingValues(info.id)
    const { manifest } = info
    const settings: HubPluginSetting[] = []
    for (const definition of manifest.contributes.settings) {
      if (definition.type === 'secret') {
        settings.push({ definition, saved: await options.secrets.has(info.id, definition.key) })
      } else {
        const fallback = defaultValue(definition)
        settings.push({
          definition,
          value: values[definition.key] ?? fallback,
          defaultValue: fallback,
        })
      }
    }
    return {
      id: info.id,
      name: manifest.name,
      version: manifest.version,
      author: manifest.author,
      description: manifest.description,
      builtIn: info.builtIn,
      enabled: info.enabled,
      permissions: manifest.permissions.map((name) => ({
        name,
        granted: info.granted.includes(name),
      })),
      actions: topLevelActions(manifest.contributes.actions).map((action) => ({
        key: `${info.id}/${action.id}`,
        title: action.title,
        icon: icons[action.id] ?? '',
      })),
      settings,
    }
  }

  // Actions that can be pinned: those of enabled plugins.
  const menuKeys = (): string[] =>
    host
      .list()
      .filter((info) => info.enabled)
      .flatMap((info) =>
        topLevelActions(info.manifest.contributes.actions).map(
          (action) => `${info.id}/${action.id}`,
        ),
      )

  async function run(command: PluginCommand): Promise<PluginCommandResult> {
    switch (command.type) {
      case 'enable': {
        const info = find(command.id)
        const granted = info && acceptedPermissions(info.manifest, command.granted)
        if (!info || !granted) return invalid
        await host.setAccess(info.id, true, granted)
        return { ok: true }
      }
      case 'disable': {
        const info = find(command.id)
        if (!info) return invalid
        await host.setAccess(info.id, false, info.granted)
        return { ok: true }
      }
      case 'grant': {
        const info = find(command.id)
        if (!info || !(info.manifest.permissions as string[]).includes(command.permission)) {
          return invalid
        }
        const granted = command.granted
          ? [...info.granted, command.permission]
          : info.granted.filter((p) => p !== command.permission)
        await host.setAccess(info.id, info.enabled, acceptedPermissions(info.manifest, granted)!)
        return { ok: true }
      }
      case 'install': {
        const folder = await options.pickFolder()
        if (!folder) return { ok: false, reason: 'cancelled' }
        const result = await installPlugin(folder, options.pluginsDir, (id) => !!find(id))
        console.info(`Install from ${folder}: ${result.ok ? 'done' : result.reason}`)
        if (!result.ok) return result
        host.add(result.plugin)
        return { ok: true, installed: result.plugin.manifest.id }
      }
      case 'remove': {
        const info = find(command.id)
        if (!info || info.builtIn) return invalid
        await host.forget(info.id)
        await removePluginFolder(options.pluginsDir, info.dir)
        await options.forgetData(info.id)
        return { ok: true }
      }
      case 'removeFolder': {
        const broken = host
          .problems()
          .find((plugin) => !plugin.builtIn && basename(plugin.dir) === command.folder)
        if (!broken) return invalid
        await removePluginFolder(options.pluginsDir, broken.dir)
        host.dropProblem(broken.dir)
        return { ok: true }
      }
      case 'setting': {
        const info = find(command.id)
        const setting = info?.manifest.contributes.settings.find((s) => s.key === command.key)
        if (!info || !setting || setting.type === 'secret') return invalid
        if (!acceptsValue(setting, command.value)) return invalid
        await host.setSetting(info.id, setting.key, command.value)
        options.onChanged?.()
        return { ok: true }
      }
      case 'secret': {
        const info = find(command.id)
        const setting = info?.manifest.contributes.settings.find((s) => s.key === command.key)
        if (!info || setting?.type !== 'secret') return invalid
        try {
          if (command.value === null || command.value === '') {
            await options.secrets.remove(info.id, setting.key)
          } else {
            await options.secrets.set(info.id, setting.key, command.value)
          }
        } catch (error) {
          // The store refuses to write when safeStorage cannot encrypt.
          if (error instanceof ApiError && error.code === 'failed') {
            return { ok: false, reason: 'noSecureStorage' }
          }
          throw error
        }
        options.onChanged?.()
        return { ok: true }
      }
      case 'pin': {
        const keys = checkPinned(command.keys, menuKeys())
        if (!keys) return invalid
        await host.setPinned(keys)
        return { ok: true }
      }
    }
  }

  return {
    async view() {
      const plugins = await Promise.all(host.list().map(describe))
      // Built-in plugins first, then by name.
      plugins.sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || a.name.localeCompare(b.name))
      const known = new Set(menuKeys())
      return {
        plugins,
        problems: host.problems().map((plugin) => ({
          folder: basename(plugin.dir),
          builtIn: plugin.builtIn,
          problem: plugin.ok ? { kind: 'noManifest' } : plugin.problem,
        })),
        pinned: host.pinned().filter((key) => known.has(key)),
      }
    },
    async run(raw) {
      const command = parsePluginCommand(raw)
      if (!command) return invalid
      try {
        return await run(command)
      } catch (error) {
        console.error('Plugin command failed:', error)
        return { ok: false, reason: 'failed' }
      }
    },
  }
}
