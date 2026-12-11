import { describe, expect, it } from 'vitest'
import { isDrag } from './drag'

describe('isDrag', () => {
  const start = { x: 100, y: 100 }

  it('ignores small moves, threshold included', () => {
    expect(isDrag(start, start)).toBe(false)
    expect(isDrag(start, { x: 104, y: 100 })).toBe(false)
    expect(isDrag(start, { x: 102, y: 103 })).toBe(false)
  })

  it('starts past the threshold in any direction', () => {
    expect(isDrag(start, { x: 105, y: 100 })).toBe(true)
    expect(isDrag(start, { x: 100, y: 95 })).toBe(true)
    expect(isDrag(start, { x: 97, y: 97 })).toBe(true)
  })

  it('takes a custom threshold', () => {
    expect(isDrag(start, { x: 105, y: 100 }, 10)).toBe(false)
  })
})
