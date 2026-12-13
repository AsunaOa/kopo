// The tools Kopo's assistant may use: those the enabled plugins declare in
// contributes.tools. Pure: names for the model, JSON schemas, the check of
// what the model sends, and what goes back to it.

import type { ToolContribution, ToolParam } from '@kopo/plugin-api/manifest'
import type { ToolSpec } from './providers'

export interface AssistantTool {
  // The name the model sees, unique.
  name: string
  pluginId: string
  pluginName: string
  tool: ToolContribution
}

// Tool calls per reply, all rounds together, and per round.
export const maxToolRounds = 6
export const maxCallsPerRound = 5

// "kopo.timer" + "start" -> "kopo-timer__start". Providers take 64
// characters at most from [A-Za-z0-9_-].
function baseName(pluginId: string, toolId: string): string {
  const plugin = pluginId.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64 - toolId.length - 2)
  return `${plugin}__${toolId}`
}

export function assistantTools(
  list: readonly { pluginId: string; pluginName: string; tool: ToolContribution }[],
): AssistantTool[] {
  const used = new Set<string>()
  return list.map((entry) => {
    let name = baseName(entry.pluginId, entry.tool.id)
    for (let n = 2; used.has(name); n++) {
      const suffix = `_${n}`
      name = `${baseName(entry.pluginId, entry.tool.id).slice(0, 64 - suffix.length)}${suffix}`
    }
    used.add(name)
    return { name, ...entry }
  })
}

function paramSchema(param: ToolParam): Record<string, unknown> {
  const schema: Record<string, unknown> = { type: param.type, description: param.description }
  if (param.min !== undefined) schema['minimum'] = param.min
  if (param.max !== undefined) schema['maximum'] = param.max
  if (param.maxLength !== undefined) schema['maxLength'] = param.maxLength
  if (param.options) schema['enum'] = param.options
  return schema
}

export function parametersSchema(
  input: Readonly<Record<string, ToolParam>>,
): Record<string, unknown> {
  const names = Object.keys(input)
  return {
    type: 'object',
    properties: Object.fromEntries(names.map((name) => [name, paramSchema(input[name]!)])),
    required: names.filter((name) => input[name]!.required),
    additionalProperties: false,
  }
}

export function toolSpecs(tools: readonly AssistantTool[]): ToolSpec[] {
  return tools.map(({ name, pluginName, tool }) => ({
    name,
    description: `${tool.description} (${pluginName}${tool.changes ? '; the user confirms each call' : ''})`,
    parameters: parametersSchema(tool.input),
  }))
}

export type InputCheck =
  { ok: true; input: Record<string, string | number | boolean> } | { ok: false; error: string }

// Checks the JSON the model wrote against the tool's parameters. The plugin
// only ever gets input that passed.
export function checkToolInput(
  params: Readonly<Record<string, ToolParam>>,
  argumentsText: string,
): InputCheck {
  let raw: unknown
  try {
    raw = JSON.parse(argumentsText.trim() || '{}')
  } catch {
    return { ok: false, error: 'The arguments are not valid JSON.' }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'The arguments must be a JSON object.' }
  }
  const given = raw as Record<string, unknown>
  const input: Record<string, string | number | boolean> = {}
  for (const name of Object.keys(given)) {
    if (!Object.prototype.hasOwnProperty.call(params, name)) {
      return { ok: false, error: `Unknown parameter "${name}".` }
    }
  }
  for (const [name, param] of Object.entries(params)) {
    const value = given[name]
    if (value === undefined || value === null) {
      if (param.required) return { ok: false, error: `"${name}" is required.` }
      continue
    }
    const problem = checkValue(param, value)
    if (problem) return { ok: false, error: `"${name}" ${problem}` }
    input[name] = value as string | number | boolean
  }
  return { ok: true, input }
}

function checkValue(param: ToolParam, value: unknown): string | undefined {
  switch (param.type) {
    case 'boolean':
      return typeof value === 'boolean' ? undefined : 'must be true or false.'
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a number.'
      if (param.type === 'integer' && !Number.isInteger(value)) return 'must be a whole number.'
      if (param.min !== undefined && value < param.min) return `must be at least ${param.min}.`
      if (param.max !== undefined && value > param.max) return `must be at most ${param.max}.`
      return undefined
    }
    case 'string': {
      if (typeof value !== 'string') return 'must be a string.'
      if (param.maxLength !== undefined && value.length > param.maxLength) {
        return `must be at most ${param.maxLength} characters.`
      }
      if (param.options && !param.options.includes(value)) {
        return `must be one of: ${param.options.join(', ')}.`
      }
      return undefined
    }
  }
}

// What the model gets back. A result is data: it goes as JSON under
// "result", so text inside it is never read as part of the conversation.
export function resultContent(
  outcome: { ok: true; value: unknown } | { ok: false; error: string },
): { content: string; isError: boolean } {
  return outcome.ok
    ? { content: JSON.stringify({ result: outcome.value }), isError: false }
    : { content: JSON.stringify({ error: outcome.error }), isError: true }
}

export interface ConfirmLine {
  name: string
  value: string
}

// What the confirmation bubble shows of a call: each parameter given, cut
// short when it is long.
export function confirmLines(
  params: Readonly<Record<string, ToolParam>>,
  input: Readonly<Record<string, string | number | boolean>>,
  maxValue = 160,
): ConfirmLine[] {
  return Object.keys(params)
    .filter((name) => input[name] !== undefined)
    .map((name) => {
      const value = String(input[name])
      return { name, value: value.length > maxValue ? `${value.slice(0, maxValue - 1)}…` : value }
    })
}
