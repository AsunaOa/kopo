// The speech bubble plugins show with kopo.ui.say: flat, with a dark outline
// and a small tail towards Kopo, like the menu icons. It takes no clicks.

import { wrapText } from '../../shared/bubble'
import type { Size, Vec } from '../../shared/geometry'

const style = {
  fill: '#fbf8ff',
  outline: '#2a2140',
  text: '#2a2140',
  font: '500 13px system-ui, "Segoe UI", sans-serif',
  lineHeight: 17,
  paddingX: 10,
  paddingY: 7,
  maxTextWidth: 220,
  tail: 8,
  radius: 10,
  // Seconds to fade in and out.
  fade: 0.15,
}

export interface Bubble {
  text: string
  // Seconds left, counted down by `stepBubble`.
  left: number
  shownFor: number
}

export function showBubble(text: string, durationMs: number): Bubble {
  return { text, left: durationMs / 1000, shownFor: 0 }
}

export function stepBubble(bubble: Bubble | undefined, dt: number): Bubble | undefined {
  if (!bubble) return undefined
  const left = bubble.left - dt
  return left <= 0 ? undefined : { ...bubble, left, shownFor: bubble.shownFor + dt }
}

// `head` is the top centre of Kopo; the tail points at it.
export function drawBubble(
  ctx: CanvasRenderingContext2D,
  bubble: Bubble,
  head: Vec,
  canvas: Size,
): void {
  ctx.save()
  ctx.font = style.font
  const lines = wrapText(bubble.text, style.maxTextWidth, (line) => ctx.measureText(line).width)
  if (lines.length === 0) {
    ctx.restore()
    return
  }
  const textWidth = Math.max(...lines.map((line) => ctx.measureText(line).width))
  const width = Math.ceil(textWidth) + style.paddingX * 2
  const height = lines.length * style.lineHeight + style.paddingY * 2
  const bottom = head.y - style.tail - 4
  const top = Math.max(2, bottom - height)
  const left = Math.min(Math.max(2, head.x - width / 2), canvas.width - width - 2)
  const tailX = Math.min(
    Math.max(left + style.radius + style.tail, head.x),
    left + width - style.radius - style.tail,
  )

  ctx.globalAlpha = Math.min(1, bubble.shownFor / style.fade, bubble.left / style.fade)
  ctx.fillStyle = style.fill
  ctx.strokeStyle = style.outline
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.roundRect(left, top, width, height, style.radius)
  ctx.moveTo(tailX - style.tail, top + height)
  ctx.lineTo(tailX, top + height + style.tail)
  ctx.lineTo(tailX + style.tail, top + height)
  ctx.fill()
  ctx.stroke()
  // Hide the outline between the box and the tail.
  ctx.fillRect(tailX - style.tail + 1.5, top + height - 2, style.tail * 2 - 3, 3)

  ctx.fillStyle = style.text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, index) => {
    ctx.fillText(line, left + width / 2, top + style.paddingY + style.lineHeight * (index + 0.5))
  })
  ctx.restore()
}
