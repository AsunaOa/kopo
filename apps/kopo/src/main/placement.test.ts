import { describe, expect, it } from 'vitest'
import { companionBounds } from './placement'

const size = { width: 360, height: 300 }

describe('companionBounds', () => {
  it('sits at the bottom right of the work area', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 }
    expect(companionBounds(workArea, size)).toEqual({ x: 1536, y: 740, width: 360, height: 300 })
  })

  it('follows a work area that does not start at the origin', () => {
    const workArea = { x: -1280, y: 100, width: 1280, height: 984 }
    expect(companionBounds(workArea, size, 0)).toEqual({ x: -360, y: 784, width: 360, height: 300 })
  })

  it('stays inside a work area smaller than the window', () => {
    const workArea = { x: 10, y: 20, width: 200, height: 100 }
    expect(companionBounds(workArea, size)).toMatchObject({ x: 10, y: 20 })
  })

  it('rounds fractional work areas', () => {
    const workArea = { x: 0.5, y: 0, width: 1536.4, height: 816.8 }
    const bounds = companionBounds(workArea, size)
    expect(Number.isInteger(bounds.x)).toBe(true)
    expect(Number.isInteger(bounds.y)).toBe(true)
  })
})
