import { describe, expect, it } from 'vitest'
import { bubbleShape, bubbleStyle, drawBubble, layoutBubble, showBubble } from './speech-bubble'
import { fakeContext } from './test-canvas'

function picture(cells: ReturnType<typeof bubbleShape>['cells']): string[] {
  return cells.map((row) =>
    row.map((cell) => (cell === 'outline' ? '#' : cell === 'fill' ? '.' : ' ')).join(''),
  )
}

describe('bubbleShape', () => {
  it('has notched corners and a stepped tail under its column', () => {
    expect(picture(bubbleShape(9, 4, 4).cells)).toEqual([
      ' ####### ',
      '#.......#',
      '#.......#',
      ' ##...## ',
      '  #...#  ',
      '   #.#   ',
      '    #    ',
    ])
  })

  it('keeps the tail away from the corners', () => {
    expect(bubbleShape(12, 4, 0).tail).toBe(3)
    expect(bubbleShape(12, 4, 40).tail).toBe(8)
  })
})

describe('layoutBubble', () => {
  const canvas = { width: 360, height: 300 }

  it('sits above the head with its tail on it', () => {
    const layout = layoutBubble({ width: 60, height: 16 }, { x: 180, y: 200 }, canvas, 3)
    const { shape, x, y, cell } = layout
    const bottom = y + (shape.rows + bubbleStyle.tail + 1) * cell
    expect(bottom).toBeLessThanOrEqual(200 - bubbleStyle.gap)
    expect(Math.abs(x + (shape.tail + 0.5) * cell - 180)).toBeLessThanOrEqual(cell)
  })

  it('stays inside the canvas near its edges', () => {
    const near = layoutBubble({ width: 200, height: 32 }, { x: 20, y: 200 }, canvas, 3)
    expect(near.x).toBeGreaterThanOrEqual(2)
    const far = layoutBubble({ width: 200, height: 32 }, { x: 350, y: 200 }, canvas, 3)
    expect(far.x + far.shape.columns * far.cell).toBeLessThanOrEqual(canvas.width - 2)
    const high = layoutBubble({ width: 200, height: 64 }, { x: 180, y: 10 }, canvas, 3)
    expect(high.y).toBeGreaterThanOrEqual(2)
  })
})

describe('drawBubble', () => {
  const head = { x: 180, y: 200 }
  const canvas = { width: 360, height: 300 }

  it('draws the bubble and the pixel text in whole screen pixels', () => {
    const { ctx, calls } = fakeContext()
    ctx.setTransform(1.25, 0, 0, 1.25, 0, 0)
    drawBubble(ctx, showBubble('Bonjour !', 2000), head, canvas)
    const rects = calls.filter((call) => call.name === 'fillRect')
    expect(rects.length).toBeGreaterThan(20)
    for (const { args } of rects) {
      for (const value of args) expect(Number.isInteger(value)).toBe(true)
    }
    expect(calls.some((call) => call.name === 'fillText')).toBe(false)
  })

  it('falls back to the system font for characters the pixel font lacks', () => {
    const { ctx, calls } = fakeContext()
    drawBubble(ctx, showBubble('Hi 👋', 2000), head, canvas)
    expect(calls.some((call) => call.name === 'fillText' && call.args[0] === 'Hi 👋')).toBe(true)
  })
})
