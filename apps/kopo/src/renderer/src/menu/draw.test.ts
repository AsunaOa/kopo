import { describe, expect, it } from 'vitest'
import { fakeContext } from '../test-canvas'
import { drawIcon } from './draw'
import type { MenuItem } from './items'

const image = { complete: true, naturalWidth: 24 } as HTMLImageElement
const item: MenuItem = { id: 'kopo.hello/hello', label: 'Say hello', image }

describe('drawIcon', () => {
  it('draws a plugin icon at every size it folds through', () => {
    for (let scale = 0; scale <= 1.25; scale += 0.005) {
      const { ctx } = fakeContext()
      expect(() =>
        drawIcon(ctx, { item, pose: { x: 10, y: 10, scale, glow: 0 }, isArrow: false }),
      ).not.toThrow()
    }
  })

  it('draws the image once the icon is big enough', () => {
    const { ctx, calls } = fakeContext()
    drawIcon(ctx, { item, pose: { x: 10, y: 10, scale: 1, glow: 0 }, isArrow: false })
    expect(calls.some((call) => call.name === 'drawImage')).toBe(true)
  })
})
