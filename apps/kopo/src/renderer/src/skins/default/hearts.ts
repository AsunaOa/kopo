// Small hearts that float up while Kopo is petted. (0, 0) is just above the
// top of the body.

import type { DefaultSkinConfig } from './config'

const cycle = 1.4
const count = 3

export function drawHearts(
  ctx: CanvasRenderingContext2D,
  config: DefaultSkinConfig,
  time: number,
): void {
  ctx.fillStyle = config.colors.heart
  for (let i = 0; i < count; i++) {
    const t = (time / cycle + i / count) % 1
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (10 + t * 12) + Math.sin(t * Math.PI * 3 + i) * 3
    const y = -4 - t * 24
    ctx.globalAlpha = Math.min(1, t * 6) * (1 - t)
    drawHeart(ctx, x, y, 3.5 + t * 2)
  }
  ctx.globalAlpha = 1
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath()
  ctx.moveTo(x, y + size * 0.9)
  ctx.bezierCurveTo(
    x - size * 1.4,
    y - size * 0.1,
    x - size * 0.7,
    y - size * 1.1,
    x,
    y - size * 0.4,
  )
  ctx.bezierCurveTo(
    x + size * 0.7,
    y - size * 1.1,
    x + size * 1.4,
    y - size * 0.1,
    x,
    y + size * 0.9,
  )
  ctx.fill()
}
