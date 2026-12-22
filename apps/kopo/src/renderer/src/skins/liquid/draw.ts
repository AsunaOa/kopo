// Drawing for the liquid skin: a flat white shape with a thin outline through
// the blob's points, and two plain black eyes floating on the surface.

import type { KopoExpression } from '@kopo/plugin-api'
import type { Vec } from '../../../../shared/geometry'
import type { LiquidSkinConfig } from './config'

type Ctx = CanvasRenderingContext2D

// A closed Catmull-Rom curve through every point, drawn as Bézier segments.
export function traceSmooth(ctx: Ctx, points: readonly Vec[]): void {
  const n = points.length
  const at = (i: number) => points[(i + n) % n] as Vec
  ctx.beginPath()
  ctx.moveTo(at(0).x, at(0).y)
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) / 6,
      p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6,
      p2.y - (p3.y - p1.y) / 6,
      p2.x,
      p2.y,
    )
  }
  ctx.closePath()
}

export function drawLiquidBody(ctx: Ctx, config: LiquidSkinConfig, points: readonly Vec[]): void {
  traceSmooth(ctx, points)
  ctx.fillStyle = config.colors.body
  ctx.fill()
  ctx.lineWidth = 1.3
  ctx.strokeStyle = config.colors.outline
  ctx.lineJoin = 'round'
  ctx.stroke()
}

export interface EyesInput {
  centre: Vec
  // How much the blob is stretched compared to its rest size, per axis.
  stretch: Vec
  gaze: Vec
  expression: KopoExpression
  blink: number
  // Open mouth while talking; this skin has none the rest of the time.
  mouth?: number
}

export function drawLiquidEyes(ctx: Ctx, config: LiquidSkinConfig, input: EyesInput): void {
  const { eyes, colors } = config
  const { centre, stretch, gaze, expression, blink } = input
  const spacing = eyes.spacing * config.blob.radius * stretch.x
  let rx = (eyes.width / 2) * Math.sqrt(stretch.x)
  let ry = (eyes.height / 2) * Math.sqrt(stretch.y)
  if (expression === 'surprised') {
    rx *= 1.18
    ry *= 1.18
  }

  ctx.strokeStyle = colors.eye
  ctx.fillStyle = colors.eye
  ctx.lineCap = 'round'

  for (const side of [-1, 1] as const) {
    const turn = 1 - side * gaze.x * 0.1
    const x = centre.x + side * spacing + gaze.x * eyes.look.x
    const y = centre.y + gaze.y * eyes.look.y + (expression === 'focused' ? 1.5 : 0)
    const erx = rx * turn

    if (expression === 'happy') {
      ctx.lineWidth = 2.8
      ctx.beginPath()
      ctx.arc(x, y + 2.5, erx, Math.PI * 1.15, Math.PI * 1.85)
      ctx.stroke()
      continue
    }
    if (expression === 'sleepy') {
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.arc(x, y - 1, erx, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
      continue
    }

    const open = Math.max(0.08, 1 - blink)
    if (open < 0.2) {
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.moveTo(x - erx, y)
      ctx.lineTo(x + erx, y)
      ctx.stroke()
      continue
    }

    ctx.save()
    if (expression === 'focused') {
      ctx.beginPath()
      ctx.rect(x - erx - 1, y - ry * 0.25, erx * 2 + 2, ry * 2)
      ctx.clip()
    }
    ctx.beginPath()
    ctx.ellipse(x, y, erx, ry * open, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  if (input.mouth !== undefined) {
    ctx.beginPath()
    ctx.ellipse(
      centre.x + gaze.x * eyes.look.x,
      centre.y + gaze.y * eyes.look.y + ry * 1.9,
      rx * 0.8,
      0.8 + rx * input.mouth,
      0,
      0,
      Math.PI * 2,
    )
    ctx.fill()
  }
}
