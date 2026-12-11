// Body, feet, shadow and sprout of the default skin.

import type { DefaultSkinConfig } from './config'
import type { BodyPose } from './pose'

// A soft mochi shape: a superellipse, rounder on top, flatter and a little
// wider at the bottom.
// Centred on (0, 0).
export function traceBody(ctx: CanvasRenderingContext2D, config: DefaultSkinConfig): void {
  const a = config.body.width / 2
  const b = config.body.height / 2
  const points = 72
  ctx.beginPath()
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const n = sin > 0 ? config.body.bottomRoundness : config.body.topRoundness
    const y = b * Math.sign(sin) * Math.abs(sin) ** (2 / n)
    const x = a * Math.sign(cos) * Math.abs(cos) ** (2 / n) * (1 + config.body.pear * (y / b))
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

export function drawBody(ctx: CanvasRenderingContext2D, config: DefaultSkinConfig): void {
  const { width, height, outlineWidth } = config.body
  const { colors } = config

  const fill = ctx.createLinearGradient(0, -height / 2, 0, height / 2)
  fill.addColorStop(0, colors.bodyLight)
  fill.addColorStop(0.55, colors.bodyMid)
  fill.addColorStop(1, colors.bodyDark)
  traceBody(ctx, config)
  ctx.fillStyle = fill
  ctx.fill()

  // Soft light from the top left, kept inside the body.
  ctx.save()
  ctx.clip()
  const glow = ctx.createRadialGradient(
    -width * 0.2,
    -height * 0.3,
    2,
    -width * 0.2,
    -height * 0.3,
    width * 0.6,
  )
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.35)')
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(-width, -height, width * 2, height * 2)
  ctx.restore()

  ctx.lineWidth = outlineWidth
  ctx.strokeStyle = colors.outline
  ctx.stroke()

  // Glossy shine.
  ctx.fillStyle = colors.shine
  ctx.beginPath()
  ctx.ellipse(-width * 0.24, -height * 0.27, width * 0.11, height * 0.06, -0.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(-width * 0.08, -height * 0.37, 1.6, 0, Math.PI * 2)
  ctx.fill()
}

// Feet are drawn before the body, so the body sits on top of them.
// (0, 0) is the floor under Kopo's centre.
export function drawFeet(
  ctx: CanvasRenderingContext2D,
  config: DefaultSkinConfig,
  pose: BodyPose,
): void {
  const { spacing, width, height } = config.feet
  ctx.fillStyle = config.colors.feet
  ctx.strokeStyle = config.colors.outline
  ctx.lineWidth = config.body.outlineWidth
  for (const [side, lift] of [
    [-1, pose.leftFootLift],
    [1, pose.rightFootLift],
  ] as const) {
    ctx.beginPath()
    ctx.ellipse(side * spacing, -height / 2 - lift, width / 2, height / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

export function drawShadow(
  ctx: CanvasRenderingContext2D,
  config: DefaultSkinConfig,
  pose: BodyPose,
): void {
  if (!pose.grounded) return
  // Smaller and lighter while the walking bounce lifts the body.
  const shrink = 1 - pose.bob * 0.04
  ctx.fillStyle = config.colors.shadow
  ctx.globalAlpha = shrink
  ctx.beginPath()
  ctx.ellipse(0, -1.5, config.body.width * 0.46 * shrink * pose.scaleX, 3.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

// A little two-leaf sprout. (0, 0) is where it grows from the top of the body.
export function drawSprout(
  ctx: CanvasRenderingContext2D,
  config: DefaultSkinConfig,
  pose: BodyPose,
): void {
  const { height, leafLength, leafWidth } = config.sprout
  const { colors } = config
  const tipX = Math.sin(pose.sproutAngle) * height
  const tipY = -Math.cos(pose.sproutAngle) * height

  ctx.strokeStyle = colors.stem
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(0, 2)
  ctx.quadraticCurveTo(tipX * 0.1, tipY * 0.6, tipX, tipY)
  ctx.stroke()

  for (const side of [-1, 1]) {
    const angle = pose.sproutAngle + side * 1.05
    ctx.save()
    ctx.translate(tipX, tipY)
    ctx.rotate(angle)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(leafWidth, -leafLength * 0.55, 0, -leafLength)
    ctx.quadraticCurveTo(-leafWidth, -leafLength * 0.55, 0, 0)
    ctx.fillStyle = colors.leaf
    ctx.fill()
    ctx.strokeStyle = colors.leafVein
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, -1)
    ctx.lineTo(0, -leafLength * 0.75)
    ctx.stroke()
    ctx.restore()
  }
}
