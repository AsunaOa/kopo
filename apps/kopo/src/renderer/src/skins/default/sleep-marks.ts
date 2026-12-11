// Little "z" marks that float up while Kopo sleeps. Drawn as lines, so no font
// is needed. (0, 0) is where they start, near the top of the body.

import type { DefaultSkinConfig } from './config'

const cycle = 2.7
const count = 3

export function drawSleepMarks(
  ctx: CanvasRenderingContext2D,
  config: DefaultSkinConfig,
  time: number,
): void {
  ctx.strokeStyle = config.colors.sleepMark
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let i = 0; i < count; i++) {
    const t = (time / cycle + i / count) % 1
    const size = 4 + t * 4
    const x = t * 14 + Math.sin(t * Math.PI * 2) * 2.5
    const y = -t * 26
    // Fade in quickly, fade out slowly.
    ctx.globalAlpha = Math.min(1, t * 5) * (1 - t)
    ctx.lineWidth = 1.4 + t * 0.6
    ctx.beginPath()
    ctx.moveTo(x - size / 2, y - size / 2)
    ctx.lineTo(x + size / 2, y - size / 2)
    ctx.lineTo(x - size / 2, y + size / 2)
    ctx.lineTo(x + size / 2, y + size / 2)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}
