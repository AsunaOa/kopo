// Small line drawings for the menu icons, centred on the origin and drawn in
// a box of `size` px. Flat strokes, like the pixel skin: no shading.

export type Glyph =
  'clock' | 'lines' | 'clipboard' | 'bubble' | 'star' | 'note' | 'sun' | 'heart' | 'arrow'

export function drawGlyph(
  ctx: CanvasRenderingContext2D,
  glyph: Glyph,
  size: number,
  color: string,
): void {
  const s = size / 2
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = Math.max(1.5, size / 9)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  switch (glyph) {
    case 'clock':
      ctx.arc(0, 0, s * 0.85, 0, Math.PI * 2)
      ctx.moveTo(0, -s * 0.5)
      ctx.lineTo(0, 0)
      ctx.lineTo(s * 0.4, s * 0.25)
      ctx.stroke()
      break
    case 'lines':
      for (const [y, width] of [
        [-0.55, 1.4],
        [0, 1.4],
        [0.55, 0.9],
      ] as const) {
        ctx.moveTo(-s * 0.7, y * s)
        ctx.lineTo(-s * 0.7 + width * s, y * s)
      }
      ctx.stroke()
      break
    case 'clipboard':
      ctx.rect(-s * 0.65, -s * 0.7, s * 1.3, s * 1.6)
      ctx.moveTo(-s * 0.3, -s * 0.85)
      ctx.lineTo(s * 0.3, -s * 0.85)
      ctx.moveTo(-s * 0.3, -s * 0.15)
      ctx.lineTo(s * 0.3, -s * 0.15)
      ctx.moveTo(-s * 0.3, s * 0.3)
      ctx.lineTo(s * 0.3, s * 0.3)
      ctx.stroke()
      break
    case 'bubble':
      ctx.moveTo(-s * 0.85, -s * 0.6)
      ctx.lineTo(s * 0.85, -s * 0.6)
      ctx.lineTo(s * 0.85, s * 0.35)
      ctx.lineTo(-s * 0.1, s * 0.35)
      ctx.lineTo(-s * 0.5, s * 0.8)
      ctx.lineTo(-s * 0.5, s * 0.35)
      ctx.lineTo(-s * 0.85, s * 0.35)
      ctx.closePath()
      ctx.stroke()
      break
    case 'star':
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? s * 0.9 : s * 0.4
        const angle = -Math.PI / 2 + (i * Math.PI) / 5
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius + s * 0.05
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.stroke()
      break
    case 'note':
      ctx.moveTo(s * 0.35, s * 0.5)
      ctx.lineTo(s * 0.35, -s * 0.8)
      ctx.lineTo(s * 0.8, -s * 0.5)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(0, s * 0.5, s * 0.38, s * 0.28, -0.3, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'sun':
      ctx.arc(0, 0, s * 0.4, 0, Math.PI * 2)
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4
        ctx.moveTo(Math.cos(angle) * s * 0.65, Math.sin(angle) * s * 0.65)
        ctx.lineTo(Math.cos(angle) * s * 0.9, Math.sin(angle) * s * 0.9)
      }
      ctx.stroke()
      break
    case 'heart':
      ctx.moveTo(0, s * 0.8)
      ctx.bezierCurveTo(-s * 1.1, 0, -s * 0.6, -s * 0.95, 0, -s * 0.4)
      ctx.bezierCurveTo(s * 0.6, -s * 0.95, s * 1.1, 0, 0, s * 0.8)
      ctx.stroke()
      break
    case 'arrow':
      ctx.moveTo(-s * 0.7, 0)
      ctx.lineTo(s * 0.7, 0)
      ctx.moveTo(s * 0.2, -s * 0.5)
      ctx.lineTo(s * 0.7, 0)
      ctx.lineTo(s * 0.2, s * 0.5)
      ctx.stroke()
      break
  }
  ctx.restore()
}
