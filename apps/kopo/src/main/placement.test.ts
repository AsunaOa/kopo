import { describe, expect, it } from 'vitest'
import {
  companionBounds,
  feetOfWindow,
  isInsideRect,
  sameRect,
  windowBoundsForFeet,
} from './placement'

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

describe('windowBoundsForFeet', () => {
  it('puts the feet at the bottom centre of the window', () => {
    expect(windowBoundsForFeet({ x: 500, y: 1040 }, size)).toEqual({
      x: 320,
      y: 740,
      width: 360,
      height: 300,
    })
  })

  it('rounds to whole pixels', () => {
    const bounds = windowBoundsForFeet({ x: 500.4, y: 1039.6 }, size)
    expect(bounds).toMatchObject({ x: 320, y: 740 })
  })

  it('is the inverse of feetOfWindow', () => {
    const bounds = { x: -1500, y: 200, width: 360, height: 300 }
    expect(windowBoundsForFeet(feetOfWindow(bounds), size)).toEqual(bounds)
    expect(feetOfWindow(bounds)).toEqual({ x: -1320, y: 500 })
  })
})

describe('sameRect', () => {
  it('compares every field', () => {
    const rect = { x: 1, y: 2, width: 3, height: 4 }
    expect(sameRect(rect, { ...rect })).toBe(true)
    expect(sameRect(rect, { ...rect, height: 5 })).toBe(false)
  })
})

describe('isInsideRect', () => {
  it('includes the top left edge and excludes the bottom right one', () => {
    const rect = { x: 0, y: 0, width: 10, height: 10 }
    expect(isInsideRect(rect, { x: 0, y: 0 })).toBe(true)
    expect(isInsideRect(rect, { x: 9.5, y: 9.5 })).toBe(true)
    expect(isInsideRect(rect, { x: 10, y: 5 })).toBe(false)
    expect(isInsideRect(rect, { x: 5, y: -1 })).toBe(false)
  })
})
