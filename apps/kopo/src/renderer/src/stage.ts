// A canvas sized for the screen density, that draws a skin with its feet at a
// given point. Used by the companion window and the skin preview page.

import type { Skin, SkinFrame } from '@kopo/plugin-api'

export interface Stage {
  readonly canvas: HTMLCanvasElement
  resize(width: number, height: number): void
  clear(): void
  // (x, y) is where the skin's feet go, in CSS pixels. `scale` zooms in, for previews.
  draw(skin: Skin, frame: SkinFrame, x: number, y: number, scale?: number): void
  // Draws anything else in CSS pixels, on top of what is there.
  paint(draw: (ctx: CanvasRenderingContext2D) => void): void
}

export function createStage(canvas: HTMLCanvasElement = document.createElement('canvas')): Stage {
  const ctx = canvas.getContext('2d')
  let width = 0
  let height = 0
  let ratio = 1

  return {
    canvas,
    resize(nextWidth, nextHeight) {
      width = nextWidth
      height = nextHeight
      ratio = window.devicePixelRatio || 1
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    },
    clear() {
      if (!ctx) return
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
    },
    draw(skin, frame, x, y, scale = 1) {
      if (!ctx) return
      ctx.save()
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.translate(x, y)
      ctx.scale(scale, scale)
      // A skin that throws should not take the companion down with it.
      try {
        skin.draw(ctx, frame)
      } catch (error) {
        console.error(`Skin ${skin.id} failed to draw:`, error)
      }
      ctx.restore()
    },
    paint(draw) {
      if (!ctx) return
      ctx.save()
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      // Same as skins: one bad frame must not stop the animation.
      try {
        draw(ctx)
      } catch (error) {
        console.error('Drawing failed:', error)
      }
      ctx.restore()
    },
  }
}
