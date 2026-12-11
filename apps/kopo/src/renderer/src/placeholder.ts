// Placeholder drawing for Kopo until the skin system exists.

export interface Placeholder {
  x: number
  y: number
  radius: number
  sleeping: boolean
}

export function drawPlaceholder(ctx: CanvasRenderingContext2D, kopo: Placeholder): void {
  const { x, y, radius, sleeping } = kopo

  ctx.fillStyle = sleeping ? '#5f9e93' : '#7ecebe'
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()

  const eyeY = y - radius * 0.15
  const eyeDx = radius * 0.35
  ctx.fillStyle = '#20302d'
  ctx.strokeStyle = '#20302d'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'

  for (const eyeX of [x - eyeDx, x + eyeDx]) {
    if (sleeping) {
      ctx.beginPath()
      ctx.moveTo(eyeX - 6, eyeY)
      ctx.lineTo(eyeX + 6, eyeY)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(eyeX, eyeY, 5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}
