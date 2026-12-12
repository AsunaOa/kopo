import { describe, expect, it } from 'vitest'
import { readNumber } from './setting-input'

describe('readNumber', () => {
  it('reads numbers, with a comma or a dot', () => {
    expect(readNumber(' 25 ')).toEqual({ ok: true, value: 25 })
    expect(readNumber('2,5')).toEqual({ ok: true, value: 2.5 })
    expect(readNumber('-3', -5, 5)).toEqual({ ok: true, value: -3 })
  })

  it('refuses text and values out of range', () => {
    expect(readNumber('')).toEqual({ ok: false, problem: 'invalid' })
    expect(readNumber('abc')).toEqual({ ok: false, problem: 'invalid' })
    expect(readNumber('Infinity')).toEqual({ ok: false, problem: 'invalid' })
    expect(readNumber('0', 1, 240)).toEqual({ ok: false, problem: 'range' })
    expect(readNumber('241', 1, 240)).toEqual({ ok: false, problem: 'range' })
    expect(readNumber('240', 1, 240)).toEqual({ ok: true, value: 240 })
  })
})
