import { describe, expect, it } from 'vitest'
import { checkApiRange, parseRange, parseVersion, satisfies, type Version } from './range'

function accepts(range: string, version: string): boolean {
  const parsed = parseRange(range)
  if (!parsed) throw new Error(`not parsed: ${range}`)
  return satisfies(parseVersion(version) as Version, parsed)
}

describe('parseVersion', () => {
  it('reads x.y.z', () => {
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3])
    expect(parseVersion('0.0.0')).toEqual([0, 0, 0])
    expect(parseVersion('10.20.30')).toEqual([10, 20, 30])
  })

  it('refuses anything else', () => {
    for (const text of ['1', '1.2', '1.2.3.4', '01.2.3', '1.2.3-beta', 'v1.2.3', ' 1.2.3', '']) {
      expect(parseVersion(text), text).toBeNull()
    }
  })
})

describe('parseRange and satisfies', () => {
  const cases: Array<[range: string, yes: string[], no: string[]]> = [
    ['1.2.3', ['1.2.3'], ['1.2.4', '1.2.2']],
    ['1.2', ['1.2.0', '1.2.9'], ['1.3.0', '1.1.9']],
    ['1.2.x', ['1.2.0', '1.2.9'], ['1.3.0']],
    ['1', ['1.0.0', '1.9.9'], ['2.0.0', '0.9.9']],
    ['1.x', ['1.0.0', '1.9.9'], ['2.0.0']],
    ['1.X.x', ['1.4.0'], ['2.0.0']],
    ['^1', ['1.0.0', '1.99.0'], ['2.0.0', '0.9.0']],
    ['^1.2', ['1.2.0', '1.9.0'], ['1.1.9', '2.0.0']],
    ['^1.2.3', ['1.2.3', '1.9.0'], ['1.2.2', '2.0.0']],
    ['^0.2.3', ['0.2.3', '0.2.9'], ['0.3.0', '0.2.2']],
    ['^0.0.3', ['0.0.3'], ['0.0.4', '0.0.2']],
    ['^0', ['0.0.0', '0.9.0'], ['1.0.0']],
    ['^0.0', ['0.0.5'], ['0.1.0']],
    ['~1.2.3', ['1.2.3', '1.2.9'], ['1.3.0', '1.2.2']],
    ['~1.2', ['1.2.0', '1.2.9'], ['1.3.0']],
    ['~1', ['1.0.0', '1.9.0'], ['2.0.0']],
    ['>=1.0.0 <2.0.0', ['1.0.0', '1.5.0'], ['2.0.0', '0.9.9']],
    ['>1.0.0', ['1.0.1', '3.0.0'], ['1.0.0']],
    ['<=1.4.0', ['1.4.0', '0.1.0'], ['1.4.1']],
    ['=1.0.0', ['1.0.0'], ['1.0.1']],
    ['^1 || ^2', ['1.0.0', '2.3.0'], ['3.0.0', '0.1.0']],
    ['  ^1  ', ['1.0.0'], []],
  ]

  for (const [range, yes, no] of cases) {
    it(range, () => {
      for (const version of yes) expect(accepts(range, version), version).toBe(true)
      for (const version of no) expect(accepts(range, version), version).toBe(false)
    })
  }

  it('refuses forms outside the subset', () => {
    const bad = [
      '',
      ' ',
      '*',
      'x',
      'latest',
      '1.x.3',
      '^1.x.3',
      '>=1',
      '>= 1.0.0',
      '1.0.0 - 2.0.0',
      '^1.0.0-beta',
      '^01',
      'v1',
      '^1 ||',
      '|| ^1',
      '^^1',
      '~>1.2',
    ]
    for (const range of bad) expect(parseRange(range), range).toBeNull()
  })
})

describe('checkApiRange', () => {
  it('accepts ranges that include the supported version', () => {
    expect(checkApiRange('^1', '1.0.0')).toBe('ok')
    expect(checkApiRange('~1.0', '1.0.0')).toBe('ok')
    expect(checkApiRange('1.x', '1.0.0')).toBe('ok')
    expect(checkApiRange('>=1.0.0 <2.0.0', '1.0.0')).toBe('ok')
    expect(checkApiRange('^1.2', '1.4.0')).toBe('ok')
  })

  it('reports a bad range', () => {
    expect(checkApiRange('one', '1.0.0')).toBe('syntax')
  })

  it('reports a newer major version', () => {
    expect(checkApiRange('^2', '1.0.0')).toBe('newerMajor')
    expect(checkApiRange('>=2.0.0', '1.4.0')).toBe('newerMajor')
    expect(checkApiRange('^2 || ^3', '1.0.0')).toBe('newerMajor')
  })

  it('reports other ranges the core does not meet', () => {
    // Same major, but a newer minor version than the core has.
    expect(checkApiRange('^1.3', '1.0.0')).toBe('unsupported')
    // Only older versions.
    expect(checkApiRange('^0.5', '1.0.0')).toBe('unsupported')
    expect(checkApiRange('<1.0.0', '1.0.0')).toBe('unsupported')
    // One alternative is older, so updating Kopo is not the whole answer.
    expect(checkApiRange('^0 || ^2', '1.0.0')).toBe('unsupported')
  })
})
