// Draws the arc menu: flat round icons with a dark outline, a flat halo on
// the hovered one, and its name in a small tag. No blur or gradients, to sit
// well next to the pixel skin.

import type { Size } from '../../../shared/geometry'
import { drawGlyph } from './glyphs'
import type { MenuItem } from './items'
import type { IconPose } from './motion'

export const menuStyle = {
  itemRadius: 18,
  gap: 6,
  fill: '#fbf8ff',
  arrowFill: '#e6def9',
  outline: '#2a2140',
  glyph: '#2a2140',
  halo: '#b9a6f0',
  // Extra radius of the halo when fully hovered.
  haloWidth: 5,
  label: {
    fill: '#2a2140',
    text: '#fbf8ff',
    font: '600 12px system-ui, "Segoe UI", sans-serif',
    height: 20,
    paddingX: 8,
    // Space between the icon and the tag.
    offset: 6,
  },
}

export interface DrawnIcon {
  item: MenuItem
  pose: IconPose
  isArrow: boolean
}

export function drawIcon(ctx: CanvasRenderingContext2D, { item, pose, isArrow }: DrawnIcon): void {
  const radius = menuStyle.itemRadius * pose.scale
  if (radius < 0.5) return
  ctx.save()
  ctx.translate(pose.x, pose.y)
  if (pose.glow > 0.01) {
    ctx.globalAlpha = 0.6 * pose.glow
    ctx.fillStyle = menuStyle.halo
    ctx.beginPath()
    ctx.arc(0, 0, radius + menuStyle.haloWidth * pose.glow, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = isArrow ? menuStyle.arrowFill : menuStyle.fill
  ctx.strokeStyle = menuStyle.outline
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  const image = item.image
  // A folding icon gets smaller than the clip below can take.
  if (image?.complete && image.naturalWidth > 0 && radius > 2) {
    // The plugin icon, inside the circle.
    const size = radius * 1.25
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, radius - 1, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(image, -size / 2, -size / 2, size, size)
    ctx.restore()
  } else if (item.glyph) {
    drawGlyph(ctx, item.glyph, radius * 1.05, menuStyle.glyph)
  }
  ctx.restore()
}

// The name of the hovered icon, above it when there is room, below otherwise,
// and kept inside the window.
export function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  icon: IconPose,
  canvas: Size,
): void {
  const { label } = menuStyle
  ctx.save()
  ctx.font = label.font
  const width = Math.ceil(ctx.measureText(text).width) + label.paddingX * 2
  const radius = menuStyle.itemRadius * icon.scale + menuStyle.haloWidth
  let top = icon.y - radius - label.offset - label.height
  if (top < 2) top = icon.y + radius + label.offset
  const left = Math.min(Math.max(2, icon.x - width / 2), canvas.width - width - 2)
  ctx.globalAlpha = Math.min(1, icon.glow * 1.5)
  ctx.fillStyle = label.fill
  ctx.beginPath()
  ctx.roundRect(left, top, width, label.height, label.height / 2)
  ctx.fill()
  ctx.fillStyle = label.text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, left + width / 2, top + label.height / 2 + 0.5)
  ctx.restore()
}
