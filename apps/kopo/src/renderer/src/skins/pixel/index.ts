// The pixel skin: a small chubby creature with pointy ears, drawn as a pixel
// sprite with flat colours and animated in a few clear steps. It only knows
// the public Skin interface.

import type { Skin } from '@kopo/plugin-api'
import { pixelSkinConfig, type PixelSkinConfig } from './config'
import { buildSprite, type Sprite } from './sprite'

export { pixelSkinConfig, type PixelSkinConfig } from './config'

export function createPixelSkin(config: PixelSkinConfig = pixelSkinConfig): Skin {
  const { body, feet, unit } = config
  return {
    id: config.id,
    // The body and legs; the room above the head in the sprite is only for marks.
    size: { width: (body.width + 2) * unit, height: (body.height + feet.height + 3) * unit },
    draw(ctx, frame) {
      drawSprite(ctx, buildSprite(frame, config), unit, frame.lean)
    },
  }
}

// Draws the sprite with its bottom centre at (0, 0), every sprite pixel a
// whole number of screen pixels, so the art stays crisp at any screen scale.
// Leaning, each row moves over by whole sprite pixels, more towards the top.
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  unit: number,
  lean = 0,
): void {
  const transform = ctx.getTransform()
  const size = Math.max(1, Math.round(unit * transform.a))
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, Math.round(transform.e), Math.round(transform.f))
  const left = -(sprite.width / 2) * size
  const top = -sprite.height * size
  for (let y = 0; y < sprite.height; y++) {
    const over = leanShift(lean, sprite.height - 1 - y) * size
    // Runs of the same colour are drawn as one rectangle.
    let x = 0
    while (x < sprite.width) {
      const color = sprite.pixels[y * sprite.width + x]
      let end = x + 1
      while (end < sprite.width && sprite.pixels[y * sprite.width + end] === color) end++
      if (color) {
        ctx.fillStyle = color
        ctx.fillRect(left + over + x * size, top + y * size, (end - x) * size, size)
      }
      x = end
    }
  }
  ctx.restore()
}

// How far a row moves when Kopo leans, in sprite pixels. `up` counts rows
// from the feet, which stay put.
export function leanShift(lean: number, up: number): number {
  return Math.round(lean * Math.max(0, up - 2) * 0.24)
}
