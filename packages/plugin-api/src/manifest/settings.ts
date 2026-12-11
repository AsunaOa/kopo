// contributes.settings: the plugin's settings screen, built by the Hub.

import {
  checkKeys,
  checkUnique,
  field,
  index,
  isObject,
  namePattern,
  readArray,
  readBoolean,
  readNumber,
  readString,
  withoutUndefined,
  type Issues,
  type Obj,
} from './fields'
import type { SelectOption, SettingContribution, SettingType } from './types'

const types: readonly SettingType[] = ['boolean', 'string', 'number', 'select', 'secret']
const common = ['key', 'type', 'label', 'description']
// Fields each type adds to the common ones.
const ownFields: Record<SettingType, readonly string[]> = {
  boolean: ['default'],
  string: ['default'],
  number: ['default', 'min', 'max'],
  select: ['default', 'options'],
  secret: [],
}
const allOwnFields = ['default', 'min', 'max', 'options']

function has(obj: Obj, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function readOptions(issues: Issues, setting: Obj, path: string): SelectOption[] {
  const at = field(path, 'options')
  if (!has(setting, 'options')) {
    issues.add(at, 'field.missing')
    return []
  }
  const list = readArray(issues, setting, 'options', path)
  if (Array.isArray(setting.options) && list.length === 0) issues.add(at, 'array.empty')

  const options: SelectOption[] = []
  const values = new Set<string>()
  list.forEach((value, i) => {
    const optionPath = index(at, i)
    if (!isObject(value)) {
      issues.add(optionPath, 'expected.object')
      return
    }
    checkKeys(issues, value, optionPath, ['value', 'label'])
    const optionValue = readString(issues, value, 'value', optionPath, { required: true, max: 100 })
    const label = readString(issues, value, 'label', optionPath, { required: true, max: 60 })
    if (optionValue !== undefined) {
      checkUnique(issues, values, optionValue, field(optionPath, 'value'))
    }
    if (optionValue !== undefined && label !== undefined)
      options.push({ value: optionValue, label })
  })
  return options
}

function readNumberFields(issues: Issues, setting: Obj, path: string): Obj {
  const min = readNumber(issues, setting, 'min', path)
  const max = readNumber(issues, setting, 'max', path)
  const fallback = readNumber(issues, setting, 'default', path)
  if (min !== undefined && max !== undefined && min > max) {
    issues.add(field(path, 'min'), 'setting.minMax', { min, max })
  } else if (
    fallback !== undefined &&
    ((min !== undefined && fallback < min) || (max !== undefined && fallback > max))
  ) {
    issues.add(field(path, 'default'), 'setting.defaultRange', { value: fallback })
  }
  return { default: fallback, min, max }
}

function readSelectFields(issues: Issues, setting: Obj, path: string): Obj {
  const options = readOptions(issues, setting, path)
  const fallback = readString(issues, setting, 'default', path, { max: 100 })
  const values = options.map((option) => option.value)
  if (fallback !== undefined && options.length > 0 && !values.includes(fallback)) {
    issues.add(field(path, 'default'), 'setting.defaultOption', { value: fallback })
  }
  return { options, default: fallback }
}

// An empty default is fine for a text field.
function readStringDefault(issues: Issues, setting: Obj, path: string): string | undefined {
  if (!has(setting, 'default')) return undefined
  const value = setting.default
  const at = field(path, 'default')
  if (typeof value !== 'string') issues.add(at, 'expected.string')
  else if (value.length > 1000) issues.add(at, 'string.tooLong', { max: 1000 })
  else return value
  return undefined
}

function readSetting(
  issues: Issues,
  value: unknown,
  path: string,
): SettingContribution | undefined {
  if (!isObject(value)) {
    issues.add(path, 'expected.object')
    return undefined
  }

  const key = readString(issues, value, 'key', path, { required: true, max: 64 })
  if (key !== undefined && !namePattern.test(key)) issues.add(field(path, 'key'), 'name.format')
  const label = readString(issues, value, 'label', path, { required: true, max: 60 })
  const description = readString(issues, value, 'description', path, { max: 200 })
  const typeName = readString(issues, value, 'type', path, { required: true, max: 20 })

  const type = types.find((name) => name === typeName)
  if (type === undefined) {
    if (typeName !== undefined) {
      issues.add(field(path, 'type'), 'value.notAllowed', {
        value: typeName,
        allowed: types.join(', '),
      })
    }
    // Without a known type, the type's own fields cannot be judged.
    checkKeys(issues, value, path, [...common, ...allOwnFields])
    return undefined
  }

  if (type === 'secret' && has(value, 'default')) {
    issues.add(field(path, 'default'), 'setting.secretDefault')
    checkKeys(issues, value, path, [...common, 'default'], allOwnFields)
  } else {
    checkKeys(issues, value, path, [...common, ...ownFields[type]], allOwnFields)
  }

  let own: Obj = {}
  if (type === 'boolean') own = { default: readBoolean(issues, value, 'default', path) }
  if (type === 'string') own = { default: readStringDefault(issues, value, path) }
  if (type === 'number') own = readNumberFields(issues, value, path)
  if (type === 'select') own = readSelectFields(issues, value, path)

  // Only used when the whole manifest is valid, so every field is set by then.
  return withoutUndefined({
    key,
    type,
    label,
    description,
    ...own,
  }) as unknown as SettingContribution
}

export function readSettings(issues: Issues, list: unknown[], path: string): SettingContribution[] {
  const settings: SettingContribution[] = []
  const keys = new Set<string>()
  list.forEach((value, i) => {
    const at = index(path, i)
    const setting = readSetting(issues, value, at)
    if (setting) settings.push(setting)
    const key = isObject(value) ? value.key : undefined
    if (typeof key === 'string') checkUnique(issues, keys, key, field(at, 'key'))
  })
  return settings
}
