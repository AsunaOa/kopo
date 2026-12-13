// What the validator reports. Each problem has the path of the field
// ("contributes.actions[1].id"), a code and the values its message needs, so
// an app can show it in the user's language. `describeIssue` gives an English
// message for plugin authors and logs.

export const manifestIssueCodes = [
  'json.syntax',
  'field.missing',
  'field.unknown',
  'field.notAllowed',
  'expected.object',
  'expected.array',
  'expected.string',
  'expected.number',
  'expected.boolean',
  'value.notAllowed',
  'value.duplicate',
  'string.empty',
  'string.tooLong',
  'array.empty',
  'id.format',
  'id.reserved',
  'name.format',
  'version.format',
  'kopoApi.syntax',
  'kopoApi.newerMajor',
  'kopoApi.unsupported',
  'path.absolute',
  'path.url',
  'path.parent',
  'path.invalid',
  'path.extension',
  'permission.unknown',
  'permission.notAvailable',
  'permission.host',
  'activation.unknown',
  'activation.noAction',
  'group.noAction',
  'group.size',
  'group.twice',
  'setting.minMax',
  'setting.defaultRange',
  'setting.defaultOption',
  'setting.secretDefault',
  'skins.reserved',
  'tool.idFormat',
  'tool.tooMany',
  'tool.maxLength',
] as const

export type ManifestIssueCode = (typeof manifestIssueCodes)[number]

export interface ManifestIssue {
  // Where the problem is, in JavaScript notation. Empty for the whole file.
  path: string
  code: ManifestIssueCode
  params?: Record<string, string | number>
}

const english: Record<ManifestIssueCode, string> = {
  'json.syntax': 'The file is not valid JSON: {detail}',
  'field.missing': 'This field is required.',
  'field.unknown': 'Unknown field.',
  'field.notAllowed': 'This field is not allowed here.',
  'expected.object': 'Must be an object.',
  'expected.array': 'Must be an array.',
  'expected.string': 'Must be a string.',
  'expected.number': 'Must be a number.',
  'expected.boolean': 'Must be true or false.',
  'value.notAllowed': '"{value}" is not allowed. Use one of: {allowed}.',
  'value.duplicate': '"{value}" appears more than once.',
  'string.empty': 'Must not be empty.',
  'string.tooLong': 'Must be at most {max} characters.',
  'array.empty': 'Must have at least one item.',
  'id.format':
    'Must be lowercase words separated by dots, like "dev.example.timer" (letters, digits and hyphens, each word starting with a letter).',
  'id.reserved': 'Ids starting with "kopo." are reserved for built-in plugins.',
  'name.format':
    'Must start with a letter and use only letters, digits, "-" and "_" (64 characters at most).',
  'version.format': 'Must be a version like "1.2.3".',
  'kopoApi.syntax':
    '"{range}" is not a supported range. Use a form like "^1", "~1.2", "1.x" or ">=1.0.0 <2.0.0".',
  'kopoApi.newerMajor':
    'This plugin needs plugin API {range}, but this Kopo supports {supported}. Update Kopo to use it.',
  'kopoApi.unsupported':
    'This plugin needs plugin API {range}, but this Kopo supports {supported}.',
  'path.absolute': 'Must be a path inside the plugin folder, not an absolute path.',
  'path.url': 'Must be a path inside the plugin folder, not a URL.',
  'path.parent': 'Must not go up with "..".',
  'path.invalid':
    'Must be a relative path with "/" between folders, without empty parts or the characters \\ : % ? #.',
  'path.extension': 'Must be a {expected} file.',
  'permission.unknown': 'Unknown permission "{permission}".',
  'permission.notAvailable': 'The permission "{permission}" is not available yet.',
  'permission.host':
    '"{host}" is not a valid host. Use a lowercase host name or IPv4 address, with an optional port, like "api.example.com" or "localhost:8080".',
  'activation.unknown':
    'Unknown activation event "{event}". Use "onStartup" or "onAction:<action id>".',
  'activation.noAction': 'There is no action with the id "{action}".',
  'group.noAction': 'There is no instant or panel action with the id "{action}".',
  'group.size': 'A group holds 2 to 4 actions.',
  'group.twice': 'The action "{action}" is already in another group.',
  'setting.minMax': 'min ({min}) must not be greater than max ({max}).',
  'setting.defaultRange': 'The default ({value}) must be between min and max.',
  'setting.defaultOption': 'The default "{value}" must be one of the option values.',
  'setting.secretDefault': 'A secret setting cannot have a default.',
  'skins.reserved': 'Skins from plugins are not supported yet. Leave this list empty.',
  'tool.idFormat':
    'Must start with a letter and use only letters, digits, "-" and "_" (40 characters at most).',
  'tool.tooMany': 'At most {max} items.',
  'tool.maxLength': 'Must be a whole number from 1 to {max}.',
}

// Replaces {name} placeholders with the issue's params.
function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

// An English message for plugin authors, prefixed with the field path.
export function describeIssue(issue: ManifestIssue): string {
  const message = fill(english[issue.code], issue.params)
  return issue.path ? `${issue.path}: ${message}` : message
}
