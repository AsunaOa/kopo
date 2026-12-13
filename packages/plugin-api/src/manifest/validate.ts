// Checks a kopo-plugin.json and reports every problem it finds, each with the
// path of the field. Unknown fields are errors: a typo such as "permision"
// would otherwise be ignored without a word.

import { readActions } from './actions'
import {
  checkKeys,
  checkUnique,
  field,
  index,
  isObject,
  Issues,
  readArray,
  readPath,
  readString,
  withoutUndefined,
} from './fields'
import type { ManifestIssue } from './issues'
import { checkPermission } from './permissions'
import { checkApiRange, parseVersion } from './range'
import { readSettings } from './settings'
import { readTools } from './tools'
import type { ActivationEvent, Contributions, Permission, PluginManifest } from './types'
import { apiVersion } from '../version'

export type ManifestResult =
  { ok: true; manifest: PluginManifest } | { ok: false; errors: ManifestIssue[] }

export interface ValidateOptions {
  // The API version the core supports. Defaults to this package's version.
  apiVersion?: string
  // Built-in plugins may use ids starting with "kopo.".
  builtIn?: boolean
}

const topFields = [
  'id',
  'name',
  'version',
  'author',
  'description',
  'kopoApi',
  'main',
  'activation',
  'permissions',
  'contributes',
]
const contributesFields = ['actions', 'settings', 'tools', 'skins']

const idPattern = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/

function readId(issues: Issues, manifest: Record<string, unknown>, builtIn: boolean): void {
  const id = readString(issues, manifest, 'id', '', { required: true, max: 100 })
  if (id === undefined) return
  if (!idPattern.test(id)) issues.add('id', 'id.format')
  else if (id.startsWith('kopo.') && !builtIn) issues.add('id', 'id.reserved')
}

function readPermissions(issues: Issues, list: unknown[]): Permission[] {
  const seen = new Set<string>()
  list.forEach((value, i) => {
    const at = index('permissions', i)
    if (typeof value !== 'string') {
      issues.add(at, 'expected.string')
      return
    }
    const problem = checkPermission(value)
    if (problem === 'permission.host') {
      issues.add(at, problem, { host: value.slice('network:'.length) })
    } else if (problem) {
      issues.add(at, problem, { permission: value })
    }
    checkUnique(issues, seen, value, at)
  })
  return list as Permission[]
}

function readActivation(
  issues: Issues,
  list: unknown[],
  actionIds: Set<string>,
): ActivationEvent[] {
  const seen = new Set<string>()
  list.forEach((value, i) => {
    const at = index('activation', i)
    if (typeof value !== 'string') {
      issues.add(at, 'expected.string')
      return
    }
    if (value.startsWith('onAction:')) {
      const action = value.slice('onAction:'.length)
      if (!actionIds.has(action)) issues.add(at, 'activation.noAction', { action })
    } else if (value !== 'onStartup') {
      issues.add(at, 'activation.unknown', { event: value })
    }
    checkUnique(issues, seen, value, at)
  })
  return list as ActivationEvent[]
}

function readContributes(
  issues: Issues,
  manifest: Record<string, unknown>,
): { contributes: Contributions; actionIds: Set<string> } {
  const empty: Contributions = { actions: [], settings: [], tools: [], skins: [] }
  if (!Object.prototype.hasOwnProperty.call(manifest, 'contributes')) {
    return { contributes: empty, actionIds: new Set() }
  }
  const value = manifest.contributes
  if (!isObject(value)) {
    issues.add('contributes', 'expected.object')
    return { contributes: empty, actionIds: new Set() }
  }
  checkKeys(issues, value, 'contributes', contributesFields)
  const { actions, ids } = readActions(
    issues,
    readArray(issues, value, 'actions', 'contributes'),
    field('contributes', 'actions'),
  )
  const settings = readSettings(
    issues,
    readArray(issues, value, 'settings', 'contributes'),
    field('contributes', 'settings'),
  )
  const tools = readTools(
    issues,
    readArray(issues, value, 'tools', 'contributes'),
    field('contributes', 'tools'),
  )
  if (readArray(issues, value, 'skins', 'contributes').length > 0) {
    issues.add('contributes.skins', 'skins.reserved')
  }
  return { contributes: { actions, settings, tools, skins: [] }, actionIds: ids }
}

// Validates an already parsed manifest. On success the manifest comes back
// with only the known fields and with empty lists for the missing ones.
export function validateManifest(input: unknown, options: ValidateOptions = {}): ManifestResult {
  const supported = options.apiVersion ?? apiVersion
  const issues = new Issues()
  if (!isObject(input)) {
    issues.add('', 'expected.object')
    return { ok: false, errors: issues.list }
  }

  checkKeys(issues, input, '', topFields)
  readId(issues, input, options.builtIn ?? false)
  const name = readString(issues, input, 'name', '', { required: true, max: 40 })
  const version = readString(issues, input, 'version', '', { required: true, max: 50 })
  if (version !== undefined && !parseVersion(version)) issues.add('version', 'version.format')
  const author = readString(issues, input, 'author', '', { max: 100 })
  const description = readString(issues, input, 'description', '', { max: 300 })

  const kopoApi = readString(issues, input, 'kopoApi', '', { required: true, max: 100 })
  if (kopoApi !== undefined) {
    const check = checkApiRange(kopoApi, supported)
    if (check !== 'ok') issues.add('kopoApi', `kopoApi.${check}`, { range: kopoApi, supported })
  }

  const main = readPath(issues, input, 'main', '', ['.js'])
  const { contributes, actionIds } = readContributes(issues, input)
  const activation = readActivation(issues, readArray(issues, input, 'activation', ''), actionIds)
  const permissions = readPermissions(issues, readArray(issues, input, 'permissions', ''))

  if (issues.list.length > 0) return { ok: false, errors: issues.list }
  const manifest = withoutUndefined({
    id: input.id,
    name,
    version,
    author,
    description,
    kopoApi,
    main,
    activation: [...activation],
    permissions: [...permissions],
    contributes,
  })
  return { ok: true, manifest: manifest as unknown as PluginManifest }
}

// Parses the text of kopo-plugin.json, then validates it.
export function parseManifest(text: string, options: ValidateOptions = {}): ManifestResult {
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { ok: false, errors: [{ path: '', code: 'json.syntax', params: { detail } }] }
  }
  return validateManifest(input, options)
}
