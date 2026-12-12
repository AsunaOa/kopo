import { describe, expect, it } from 'vitest'
import { panelBounds, panelSize } from './panel-bounds'

const workArea = { x: 0, y: 0, width: 1920, height: 1040 }
const kopo = (x: number, y = 944) => ({ x, y, width: 84, height: 96 })

describe('panelSize', () => {
  it('uses the default size and keeps requests within limits', () => {
    expect(panelSize()).toEqual({ width: 320, height: 400 })
    expect(panelSize({ width: 500 })).toEqual({ width: 500, height: 400 })
    expect(panelSize({ width: 10, height: 5000 })).toEqual({ width: 200, height: 800 })
    expect(panelSize({ width: 300.6 })).toEqual({ width: 301, height: 400 })
  })
})

describe('panelBounds', () => {
  const size = { width: 320, height: 400 }

  it('opens to the right of Kopo, level with its feet', () => {
    expect(panelBounds(kopo(400), size, workArea)).toEqual({
      x: 496,
      y: 640,
      width: 320,
      height: 400,
    })
  })

  it('opens to the left near the right edge', () => {
    expect(panelBounds(kopo(1800), size, workArea)).toEqual({
      x: 1468,
      y: 640,
      width: 320,
      height: 400,
    })
  })

  it('stays inside the work area', () => {
    const high = panelBounds(kopo(400, 10), size, workArea)
    expect(high.y).toBe(0)
    const small = { x: 0, y: 0, width: 300, height: 300 }
    expect(panelBounds(kopo(100, 200), size, small)).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 300,
    })
  })

  it('works on a display that does not start at 0', () => {
    const second = { x: -1280, y: 0, width: 1280, height: 984 }
    const bounds = panelBounds({ x: -100, y: 888, width: 84, height: 96 }, size, second)
    expect(bounds).toEqual({ x: -432, y: 584, width: 320, height: 400 })
  })
})
