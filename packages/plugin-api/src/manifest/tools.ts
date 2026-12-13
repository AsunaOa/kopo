// contributes.tools (API 1.4): what Kopo's assistant may do with the plugin.
// Each tool has a few plain parameters the core checks before the plugin
// ever sees a call.

import {
  checkKeys,
  checkUnique,
  field,
  has,
  index,
  isObject,
  namePattern,
  readArray,
  readBoolean,
  readNumber,
  readString,
  withoutUndefined,
  type Issues,
} from './fields'
import type { ToolContribution, ToolParam, ToolParamType } from './types'

export const toolLimits = {
  tools: 20,
  params: 10,
  // Longest text a string parameter may take, and the default.
  maxLength: 20_000,
  defaultMaxLength: 1000,
  options: 50,
} as const

const toolFields = ['id', 'title', 'description', 'changes', 'input']
const paramTypes: readonly ToolParamType[] = ['string', 'number', 'integer', 'boolean']
const paramFields = ['type', 'description', 'required', 'min', 'max', 'maxLength', 'options']
const numberFields = ['min', 'max']
const stringFields = ['maxLength', 'options']
// Tool ids and parameter names go into the provider's tool names and
// schemas, so they stay short.
const toolIdPattern = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/

function readParam(issues: Issues, value: unknown, path: string): ToolParam | undefined {
  if (!isObject(value)) {
    issues.add(path, 'expected.object')
    return undefined
  }
  const type = readString(issues, value, 'type', path, { required: true, max: 20 })
  const description = readString(issues, value, 'description', path, { required: true, max: 200 })
  const required = readBoolean(issues, value, 'required', path)
  if (type !== undefined && !(paramTypes as readonly string[]).includes(type)) {
    issues.add(field(path, 'type'), 'value.notAllowed', {
      value: type,
      allowed: paramTypes.join(', '),
    })
    checkKeys(issues, value, path, paramFields)
    return undefined
  }
  const own =
    type === 'number' || type === 'integer' ? numberFields : type === 'string' ? stringFields : []
  checkKeys(
    issues,
    value,
    path,
    ['type', 'description', 'required', ...own],
    paramFields.filter((name) => !own.includes(name)),
  )
  const param: Record<string, unknown> = { type, description, required: required ?? false }
  if (type === 'number' || type === 'integer') {
    const min = readNumber(issues, value, 'min', path)
    const max = readNumber(issues, value, 'max', path)
    if (min !== undefined && max !== undefined && min > max) {
      issues.add(path, 'setting.minMax', { min, max })
    }
    Object.assign(param, withoutUndefined({ min, max }))
  }
  if (type === 'string') {
    const maxLength = readNumber(issues, value, 'maxLength', path)
    if (
      maxLength !== undefined &&
      (!Number.isInteger(maxLength) || maxLength < 1 || maxLength > toolLimits.maxLength)
    ) {
      issues.add(field(path, 'maxLength'), 'tool.maxLength', { max: toolLimits.maxLength })
    }
    param.maxLength = maxLength ?? toolLimits.defaultMaxLength
    if (has(value, 'options')) {
      const list = readArray(issues, value, 'options', path)
      const at = field(path, 'options')
      if (Array.isArray(value.options) && list.length === 0) issues.add(at, 'array.empty')
      if (list.length > toolLimits.options)
        issues.add(at, 'tool.tooMany', { max: toolLimits.options })
      const seen = new Set<string>()
      const options: string[] = []
      list.forEach((option, i) => {
        if (typeof option !== 'string' || option === '' || option.length > 100) {
          issues.add(index(at, i), 'expected.string')
          return
        }
        checkUnique(issues, seen, option, index(at, i))
        options.push(option)
      })
      param.options = options
    }
  }
  return param as unknown as ToolParam
}

function readTool(issues: Issues, value: unknown, path: string): ToolContribution | undefined {
  if (!isObject(value)) {
    issues.add(path, 'expected.object')
    return undefined
  }
  checkKeys(issues, value, path, toolFields)
  const id = readString(issues, value, 'id', path, { required: true, max: 40 })
  if (id !== undefined && !toolIdPattern.test(id)) issues.add(field(path, 'id'), 'tool.idFormat')
  const title = readString(issues, value, 'title', path, { required: true, max: 60 })
  const description = readString(issues, value, 'description', path, { required: true, max: 500 })
  const changes = readBoolean(issues, value, 'changes', path)
  const input: Record<string, ToolParam> = {}
  if (has(value, 'input')) {
    const at = field(path, 'input')
    const raw = value.input
    if (!isObject(raw)) {
      issues.add(at, 'expected.object')
    } else {
      const names = Object.keys(raw)
      if (names.length > toolLimits.params)
        issues.add(at, 'tool.tooMany', { max: toolLimits.params })
      for (const name of names) {
        if (!namePattern.test(name) || name.length > 40) {
          issues.add(field(at, name), 'name.format')
          continue
        }
        const param = readParam(issues, raw[name], field(at, name))
        if (param) input[name] = param
      }
    }
  }
  // A tool changes something unless it says it does not: the safe default,
  // since the user confirms every change.
  return { id, title, description, changes: changes ?? true, input } as ToolContribution
}

export function readTools(issues: Issues, list: unknown[], path: string): ToolContribution[] {
  if (list.length > toolLimits.tools) issues.add(path, 'tool.tooMany', { max: toolLimits.tools })
  const tools: ToolContribution[] = []
  const ids = new Set<string>()
  list.forEach((value, i) => {
    const at = index(path, i)
    const tool = readTool(issues, value, at)
    if (tool) tools.push(tool)
    const id = isObject(value) ? value.id : undefined
    if (typeof id === 'string') checkUnique(issues, ids, id, field(at, 'id'))
  })
  return tools
}
