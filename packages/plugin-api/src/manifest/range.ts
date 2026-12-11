// A small subset of npm semver ranges, enough for `kopoApi`. No prerelease
// tags, no hyphen ranges, no "*" on its own.
//
//   1.2.3                exactly 1.2.3
//   1.2  1.2.x           >=1.2.0 <1.3.0
//   1    1.x             >=1.0.0 <2.0.0
//   ^1.2.3 ^1.2 ^1       >=1.2.3 <2.0.0 (^0.2.3 is <0.3.0, ^0.0.3 is <0.0.4)
//   ~1.2.3 ~1.2          >=1.2.3 <1.3.0 (~1 is <2.0.0)
//   >=1.0.0 >1.0.0 <2.0.0 <=1.4.0 =1.0.0   comparators take a full version
//   ">=1.2.0 <2.0.0"     a space means "and"
//   "^1 || ^2"           "||" means "or"

export type Version = readonly [major: number, minor: number, patch: number]

type Operator = '>=' | '>' | '<' | '<=' | '='

interface Comparator {
  op: Operator
  version: Version
}

// Alternatives joined by "||", each a list of comparators that must all hold.
export type Range = Comparator[][]

const number = '(0|[1-9]\\d*)'
const versionPattern = new RegExp(`^${number}\\.${number}\\.${number}$`)
const wild = '(?:x|X|\\*)'
const partialPattern = new RegExp(
  `^${number}(?:\\.(?:${number}|${wild})(?:\\.(?:${number}|${wild}))?)?$`,
)

// Parses "x.y.z". Returns null for anything else, prerelease tags included.
export function parseVersion(text: string): Version | null {
  const match = versionPattern.exec(text)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

// "1", "1.2", "1.2.3", "1.x", "1.2.x": the given numbers, up to the first
// wildcard. "1.x.3" is refused.
function parsePartial(text: string): number[] | null {
  if (!partialPattern.test(text)) return null
  const parts = text.split('.')
  const firstWild = parts.findIndex((part) => !/^\d+$/.test(part))
  const numbers = firstWild === -1 ? parts : parts.slice(0, firstWild)
  if (firstWild !== -1 && parts.slice(firstWild).some((part) => /^\d+$/.test(part))) return null
  return numbers.map(Number)
}

function between(lower: Version, upper: Version): Comparator[] {
  return [
    { op: '>=', version: lower },
    { op: '<', version: upper },
  ]
}

function caret(parts: number[]): Comparator[] {
  const [major = 0, minor = 0, patch = 0] = parts
  const lower: Version = [major, minor, patch]
  if (major > 0 || parts.length === 1) return between(lower, [major + 1, 0, 0])
  if (minor > 0 || parts.length === 2) return between(lower, [0, minor + 1, 0])
  return between(lower, [0, 0, patch + 1])
}

function tilde(parts: number[]): Comparator[] {
  const [major = 0, minor = 0, patch = 0] = parts
  const lower: Version = [major, minor, patch]
  if (parts.length === 1) return between(lower, [major + 1, 0, 0])
  return between(lower, [major, minor + 1, 0])
}

function plain(parts: number[]): Comparator[] {
  const [major = 0, minor = 0, patch = 0] = parts
  if (parts.length === 3) return [{ op: '=', version: [major, minor, patch] }]
  if (parts.length === 2) return between([major, minor, 0], [major, minor + 1, 0])
  return between([major, 0, 0], [major + 1, 0, 0])
}

function parseToken(token: string): Comparator[] | null {
  const comparator = /^(>=|<=|>|<|=)(.*)$/.exec(token)
  if (comparator) {
    const version = parseVersion(comparator[2] ?? '')
    return version ? [{ op: comparator[1] as Operator, version }] : null
  }
  const shorthand = token[0] === '^' || token[0] === '~' ? token[0] : ''
  const parts = parsePartial(token.slice(shorthand.length))
  if (!parts) return null
  if (shorthand === '^') return caret(parts)
  if (shorthand === '~') return tilde(parts)
  return plain(parts)
}

// Returns null when the text is outside the supported subset.
export function parseRange(text: string): Range | null {
  const range: Range = []
  for (const alternative of text.split('||')) {
    const tokens = alternative.trim().split(/\s+/)
    if (tokens[0] === '') return null
    const set: Comparator[] = []
    for (const token of tokens) {
      const comparators = parseToken(token)
      if (!comparators) return null
      set.push(...comparators)
    }
    range.push(set)
  }
  return range
}

function compare(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

function holds(version: Version, { op, version: other }: Comparator): boolean {
  const order = compare(version, other)
  switch (op) {
    case '>=':
      return order >= 0
    case '>':
      return order > 0
    case '<':
      return order < 0
    case '<=':
      return order <= 0
    case '=':
      return order === 0
  }
}

export function satisfies(version: Version, range: Range): boolean {
  return range.some((set) => set.every((comparator) => holds(version, comparator)))
}

// The lowest major version an alternative can accept.
function lowestMajor(set: Comparator[]): number {
  let major = 0
  for (const { op, version } of set) {
    if (op === '>=' || op === '>' || op === '=') major = Math.max(major, version[0])
  }
  return major
}

export type ApiRangeCheck = 'ok' | 'syntax' | 'newerMajor' | 'unsupported'

// Checks a plugin's `kopoApi` range against the API version the core
// supports. "newerMajor" means every alternative needs a newer major version,
// so updating Kopo can help; "unsupported" covers the rest (a newer minor
// version, or only older majors).
export function checkApiRange(text: string, supported: string): ApiRangeCheck {
  const range = parseRange(text)
  const version = parseVersion(supported)
  if (!range) return 'syntax'
  if (!version) throw new Error(`Invalid supported API version: ${supported}`)
  if (satisfies(version, range)) return 'ok'
  if (range.every((set) => lowestMajor(set) > version[0])) return 'newerMajor'
  return 'unsupported'
}
