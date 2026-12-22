// Eyes, cheeks and mouth of the default skin, one look per expression.
// (0, 0) is the centre of the body.

import type { KopoExpression, SkinFrame } from '@kopo/plugin-api'
import type { DefaultSkinConfig } from './config'

type Ctx = CanvasRenderingContext2D

export function drawFace(
  ctx: Ctx,
  config: DefaultSkinConfig,
  frame: SkinFrame,
  blink: number,
): void {
  const { gaze, expression } = frame
  ctx.save()
  ctx.translate(gaze.x * config.faceTurn.x, gaze.y * config.faceTurn.y)
  drawCheeks(ctx, config, expression)
  for (const side of [-1, 1] as const) drawEye(ctx, config, frame, side, blink)
  if (frame.mouth === undefined) drawMouth(ctx, config, expression, frame.time)
  else drawTalkingMouth(ctx, config, frame.mouth)
  ctx.restore()
}

function drawCheeks(ctx: Ctx, config: DefaultSkinConfig, expression: KopoExpression): void {
  const { spacing, y, width, height } = config.cheeks
  ctx.fillStyle = config.colors.cheek
  ctx.globalAlpha = expression === 'happy' ? 1 : expression === 'sleepy' ? 0.6 : 0.8
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(side * spacing, y, width / 2, height / 2, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function drawEye(
  ctx: Ctx,
  config: DefaultSkinConfig,
  frame: SkinFrame,
  side: -1 | 1,
  blink: number,
): void {
  const { eyes, colors } = config
  const { gaze, expression } = frame
  const x = side * eyes.spacing + gaze.x * eyes.look.x
  // Focused eyes look down a little, as if at the keyboard.
  const y = eyes.y + gaze.y * eyes.look.y + (expression === 'focused' ? 1.5 : 0)
  // The eye on the far side of the gaze looks a bit smaller, as if the head turned.
  const turn = 1 - side * gaze.x * 0.08
  let rx = (eyes.width / 2) * turn
  let ry = eyes.height / 2

  ctx.lineCap = 'round'
  ctx.strokeStyle = colors.eye
  ctx.fillStyle = colors.eye

  if (expression === 'happy') {
    // Closed, smiling eyes: ^ ^
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(x, y + 2.5, rx, Math.PI * 1.15, Math.PI * 1.85)
    ctx.stroke()
    return
  }
  if (expression === 'sleepy') {
    // Closed, relaxed eyes, curving down.
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(x, y - 1, rx, Math.PI * 0.15, Math.PI * 0.85)
    ctx.stroke()
    return
  }
  if (expression === 'surprised') {
    rx *= 1.15
    ry *= 1.15
  }

  const open = Math.max(0.08, 1 - blink)
  if (open < 0.2) {
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(x - rx, y)
    ctx.lineTo(x + rx, y)
    ctx.stroke()
    return
  }

  ctx.save()
  if (expression === 'focused') {
    // Lower the upper lid: keep only the bottom part of the eye.
    ctx.beginPath()
    ctx.rect(x - rx - 1, y - ry * 0.25, rx * 2 + 2, ry * 2)
    ctx.clip()
  }
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry * open, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  if (expression === 'focused') {
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(x - rx, y - ry * 0.25)
    ctx.lineTo(x + rx, y - ry * 0.25)
    ctx.stroke()
  }

  // Catchlights make the eyes look wet and alive. They stay where the light
  // comes from instead of following the gaze.
  if (open > 0.5) {
    const lidTop = expression === 'focused' ? y - ry * 0.25 : y - ry * open
    ctx.fillStyle = colors.catchlight
    ctx.beginPath()
    ctx.arc(x - rx * 0.3, Math.max(lidTop + 2.2, y - ry * 0.4), rx * 0.38, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + rx * 0.35, y + ry * 0.35, rx * 0.17, 0, Math.PI * 2)
    ctx.fill()
  }
}

// A round mouth that opens and closes.
function drawTalkingMouth(ctx: Ctx, config: DefaultSkinConfig, open: number): void {
  const { y, width } = config.mouth
  ctx.strokeStyle = config.colors.mouth
  ctx.fillStyle = config.colors.mouthInside
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.ellipse(0, y + 1.5, width * 0.32, 0.6 + width * 0.38 * open, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}

function drawMouth(
  ctx: Ctx,
  config: DefaultSkinConfig,
  expression: KopoExpression,
  time: number,
): void {
  const { y, width } = config.mouth
  const { colors } = config
  const half = width / 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = colors.mouth
  ctx.lineWidth = 1.8

  switch (expression) {
    case 'happy': {
      // Wide open smile with a little tongue.
      const wide = half * 1.35
      const depth = width * 0.85
      ctx.beginPath()
      ctx.moveTo(-wide, y - 1)
      ctx.quadraticCurveTo(0, y, wide, y - 1)
      ctx.quadraticCurveTo(wide * 0.9, y + depth, 0, y + depth)
      ctx.quadraticCurveTo(-wide * 0.9, y + depth, -wide, y - 1)
      ctx.closePath()
      ctx.fillStyle = colors.mouthInside
      ctx.fill()
      ctx.save()
      ctx.clip()
      ctx.fillStyle = colors.tongue
      ctx.beginPath()
      ctx.ellipse(0, y + depth, wide * 0.6, depth * 0.45, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.lineWidth = 1.5
      ctx.stroke()
      break
    }
    case 'surprised': {
      ctx.fillStyle = colors.mouthInside
      ctx.beginPath()
      ctx.ellipse(0, y + 1.5, half * 0.5, half * 0.65, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'sleepy': {
      // A tiny mouth that opens and closes with the slow breathing.
      const open = 0.8 + Math.sin(time * 1.15) * 0.35
      ctx.fillStyle = colors.mouthInside
      ctx.beginPath()
      ctx.ellipse(0, y + 1, half * 0.32, half * 0.35 * open, 0, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'focused': {
      ctx.beginPath()
      ctx.moveTo(-half * 0.55, y + 1)
      ctx.lineTo(half * 0.55, y + 1)
      ctx.stroke()
      break
    }
    default: {
      // A small, content smile.
      ctx.beginPath()
      ctx.moveTo(-half * 0.7, y)
      ctx.quadraticCurveTo(0, y + half * 0.9, half * 0.7, y)
      ctx.stroke()
    }
  }
}
