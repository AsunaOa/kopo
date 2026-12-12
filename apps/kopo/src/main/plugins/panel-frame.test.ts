import { describe, expect, it } from 'vitest'
import {
  closeBox,
  panelFrameCss,
  placePanelFrame,
  tailCellsPointingLeft,
  tailWidth,
} from './panel-frame'

const workArea = { x: 0, y: 0, width: 1920, height: 1040 }
const kopo = (x: number) => ({ x, y: 944, width: 84, height: 96 })
const size = { width: 320, height: 400 }

describe('placePanelFrame', () => {
  it('opens beside Kopo, wider by the tail, the tail on Kopo side', () => {
    const right = placePanelFrame(kopo(400), size, workArea)
    expect(right.bounds).toEqual({ x: 486, y: 640, width: 320 + tailWidth, height: 400 })
    expect(right.frame.side).toBe('left')
    const left = placePanelFrame(kopo(1800), size, workArea)
    expect(left.bounds.x + left.bounds.width).toBe(1798)
    expect(left.frame.side).toBe('right')
  })

  it('points the tail at Kopo eyes, kept off the corners', () => {
    const { frame, bounds } = placePanelFrame(kopo(400), size, workArea)
    expect(frame.tailY).toBe(Math.round(944 + 96 * 0.4 - bounds.y))
    const high = placePanelFrame({ x: 400, y: -500, width: 84, height: 96 }, size, workArea)
    expect(high.frame.tailY).toBe(18)
  })
})

describe('tail', () => {
  it('narrows to one outline pixel at the tip and opens the outline', () => {
    const rows = tailCellsPointingLeft().map((row) =>
      row.map((cell) => (cell === 'outline' ? '#' : cell === 'fill' ? 'o' : '.')).join(''),
    )
    // The same steps as the speech bubble's tail, turned on its side.
    expect(rows).toEqual(['..##', '.#oo', '#ooo', '.#oo', '..##'])
  })
})

describe('closeBox', () => {
  it('sits in the top right corner, inside the outline, whatever the tail side', () => {
    expect(closeBox({ style: 'bubble', side: 'left', tailY: 50 }, 330)).toEqual({
      x: 306,
      y: 9,
      width: 15,
      height: 15,
    })
    expect(closeBox({ style: 'bubble', side: 'right', tailY: 50 }, 330)).toEqual({
      x: 297,
      y: 9,
      width: 15,
      height: 15,
    })
  })
})

describe('panelFrameCss', () => {
  it('insets the body away from the tail side and keeps it last', () => {
    const left = panelFrameCss({ style: 'bubble', side: 'left', tailY: 100 }, 330)
    expect(left).toContain(`inset: 0 0 0 ${tailWidth}px`)
    expect(left).toContain('left: 0;')
    expect(left).toContain('top: 92.5px;')
    const right = panelFrameCss({ style: 'bubble', side: 'right', tailY: 100 }, 330)
    expect(right).toContain(`inset: 0 ${tailWidth}px 0 0`)
    expect(right).toContain('right: 0;')
    expect(left).not.toContain('<')
    // Keeps the body's background inside the bubble.
    expect(left).toContain('background: linear-gradient(transparent, transparent) !important')
  })

  it('draws no bubble for a panel without a frame, only the cross', () => {
    const css = panelFrameCss({ style: 'none', side: 'left', tailY: 100 }, 330)
    expect(css).toContain('background: transparent !important')
    expect(css).not.toContain('border-image')
    expect(css).not.toContain('html::before')
    expect(css).toContain('html::after')
  })
})
