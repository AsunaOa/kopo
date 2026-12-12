import { describe, expect, it } from 'vitest'
import { checkPinned, maxPinned, movePinned, orderMenu, togglePinned } from './pins'

const entries = ['a/1', 'a/2', 'b/1', 'c/1'].map((key) => ({ key }))
const keys = entries.map((entry) => entry.key)

describe('orderMenu', () => {
  it('puts pinned entries first in their order, then the rest as they came', () => {
    expect(orderMenu(entries, ['c/1', 'a/2']).map((e) => e.key)).toEqual([
      'c/1',
      'a/2',
      'a/1',
      'b/1',
    ])
  })

  it('ignores pins of actions that are gone or disabled', () => {
    expect(orderMenu(entries, ['x/1', 'b/1']).map((e) => e.key)).toEqual([
      'b/1',
      'a/1',
      'a/2',
      'c/1',
    ])
  })
})

describe('checkPinned', () => {
  it('accepts a short list of existing, distinct keys', () => {
    expect(checkPinned(['b/1', 'a/1'], keys)).toEqual(['b/1', 'a/1'])
    expect(checkPinned([], keys)).toEqual([])
  })

  it('refuses anything else', () => {
    const many = Array.from({ length: maxPinned + 1 }, (_, i) => `p/${i}`)
    for (const value of ['a/1', null, ['a/1', 'a/1'], ['x/1'], [1], many]) {
      expect(checkPinned(value, [...keys, ...many])).toBeUndefined()
    }
  })
})

describe('movePinned and togglePinned', () => {
  it('moves one step and stops at the ends', () => {
    expect(movePinned(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b'])
    expect(movePinned(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(movePinned(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
    expect(movePinned(['a'], 'x', 1)).toEqual(['a'])
  })

  it('pins at the end up to the limit, and unpins', () => {
    expect(togglePinned(['a'], 'b')).toEqual(['a', 'b'])
    expect(togglePinned(['a', 'b'], 'a')).toEqual(['b'])
    const full = Array.from({ length: maxPinned }, (_, i) => String(i))
    expect(togglePinned(full, 'x')).toEqual(full)
  })
})
