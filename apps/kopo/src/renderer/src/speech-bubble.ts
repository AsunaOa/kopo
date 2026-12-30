// The speech bubble plugins show with kopo.ui.say, drawn as pixel art to sit
// with the pixel skin: big square pixels, a dark outline, notched corners, a
// stepped tail pointing at Kopo, and text in the pixel font. Every pixel is a
// whole number of screen pixels, so it stays crisp at any screen scale. It
// takes no clicks.

import { wrapText } from '../../shared/bubble'
import { bubbleStyle as pixelBubble } from '../../shared/bubble-style'
import type { Size, Vec } from '../../shared/geometry'
import { canDrawPixelText, lineRows, pixelTextRuns, pixelTextWidth } from './pixel-font'

export const bubbleStyle = {
  ...pixelBubble,
  text: '#2a2140',
  // CSS pixels per font pixel of the pixel font.
  fontPixel: 2,
  // For text the pixel font cannot draw.
  font: '600 12px "Segoe UI", system-ui, sans-serif',
  lineHeight: 16,
  maxTextWidth: 200,
  // Space between the outline and the text, in bubble pixels.
  padding: { x: 3, y: 2 },
  // Rows of the tail under the box.
  tail: 2,
  // CSS pixels between the tip of the tail and Kopo's head.
  gap: 2,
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

export type BubbleCell = 'outline' | 'fill'

export interface BubbleShape {
  // The box, outline included, in bubble pixels. The tail hangs below it.
  columns: number
  rows: number
  // Column of the tail's tip.
  tail: number
  // Row by row, `columns` wide and `rows + tail rows` high; null is empty.
  cells: (BubbleCell | null)[][]
}

// The box with notched corners and a V-shaped tail under column `tail`.
// `tail` is kept away from the corners.
export function bubbleShape(columns: number, rows: number, tail: number): BubbleShape {
  const tip = Math.min(Math.max(tail, 3), columns - 4)
  const cells: (BubbleCell | null)[][] = []
  for (let y = 0; y < rows; y++) {
    const row: (BubbleCell | null)[] = []
    for (let x = 0; x < columns; x++) {
      const edgeX = x === 0 || x === columns - 1
      const edgeY = y === 0 || y === rows - 1
      if (edgeX && edgeY) row.push(null)
      else if (y === rows - 1 && Math.abs(x - tip) <= 1) row.push('fill')
      else row.push(edgeX || edgeY ? 'outline' : 'fill')
    }
    cells.push(row)
  }
  // The tail narrows one pixel each side per row and ends in one outline pixel.
  for (let step = 0; step < bubbleStyle.tail; step++) {
    const half = bubbleStyle.tail - 1 - step
    const row: (BubbleCell | null)[] = []
    for (let x = 0; x < columns; x++) {
      const distance = Math.abs(x - tip)
      if (distance === half + 1) row.push('outline')
      else if (distance <= half) row.push('fill')
      else row.push(null)
    }
    cells.push(row)
  }
  const end: (BubbleCell | null)[] = Array.from({ length: columns }, (_, x) =>
    x === tip ? 'outline' : null,
  )
  cells.push(end)
  return { columns, rows, tail: tip, cells }
}

export interface BubbleLayout {
  shape: BubbleShape
  // Top left of the box in CSS pixels.
  x: number
  y: number
  // Size of a bubble pixel in CSS pixels.
  cell: number
}

// Sizes the box for the text and puts it above Kopo's head, its tail on the
// head when it can, and the whole bubble inside the canvas.
export function layoutBubble(text: Size, head: Vec, canvas: Size, cell: number): BubbleLayout {
  const { padding } = bubbleStyle
  const columns = Math.ceil(text.width / cell) + 2 * padding.x + 2
  const rows = Math.ceil(text.height / cell) + 2 * padding.y + 2
  const width = columns * cell
  const height = (rows + bubbleStyle.tail + 1) * cell
  const x = Math.min(Math.max(2, head.x - width / 2), Math.max(2, canvas.width - width - 2))
  const y = Math.max(2, head.y - bubbleStyle.gap - height)
  const tail = Math.round((head.x - x) / cell - 0.5)
  return { shape: bubbleShape(columns, rows, tail), x, y, cell }
}

// `head` is the top centre of Kopo; the tail points at it. Returns where the
// box starts and ends, in CSS pixels, or undefined when there is no text.
export function drawBubble(
  ctx: CanvasRenderingContext2D,
  bubble: Bubble,
  head: Vec,
  canvas: Size,
): { left: number; right: number } | undefined {
  ctx.save()
  ctx.font = bubbleStyle.font
  // One bubble pixel and one font pixel are whole numbers of screen pixels.
  const ratio = ctx.getTransform().a || 1
  const size = Math.max(1, Math.round(bubbleStyle.cell * ratio))
  const dot = Math.max(1, Math.round(bubbleStyle.fontPixel * ratio))
  // The pixel font when it has every character, the system font otherwise.
  const pixel = canDrawPixelText(bubble.text)
  const measure = pixel
    ? (line: string) => (pixelTextWidth(line) * dot) / ratio
    : (line: string) => ctx.measureText(line).width
  const lineHeight = pixel ? ((lineRows + 1) * dot) / ratio : bubbleStyle.lineHeight
  const lines = wrapText(bubble.text, bubbleStyle.maxTextWidth, measure)
  if (lines.length === 0) {
    ctx.restore()
    return undefined
  }
  const textWidth = Math.max(...lines.map(measure))
  const textHeight = lines.length * lineHeight
  const layout = layoutBubble({ width: textWidth, height: textHeight }, head, canvas, size / ratio)
  const left = Math.round(layout.x * ratio)
  const top = Math.round(layout.y * ratio)

  ctx.globalAlpha = Math.min(1, bubble.shownFor / bubbleStyle.fade, bubble.left / bubbleStyle.fade)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  layout.shape.cells.forEach((row, y) => {
    // Runs of the same cell are drawn as one rectangle.
    let x = 0
    while (x < row.length) {
      const cell = row[x]
      let end = x + 1
      while (end < row.length && row[end] === cell) end++
      if (cell) {
        ctx.fillStyle = cell === 'outline' ? bubbleStyle.outline : bubbleStyle.fill
        ctx.fillRect(left + x * size, top + y * size, (end - x) * size, size)
      }
      x = end
    }
  })

  ctx.fillStyle = bubbleStyle.text
  const centerX = left + (layout.shape.columns * size) / 2
  const firstLine = top + (layout.shape.rows * size - textHeight * ratio) / 2
  if (pixel) {
    // Screen pixels from here, each line centred.
    lines.forEach((line, index) => {
      const x0 = Math.round(centerX - (pixelTextWidth(line) * dot) / 2)
      const y0 = Math.round(firstLine + index * lineHeight * ratio + dot / 2)
      for (const [x, y, length] of pixelTextRuns(line)) {
        ctx.fillRect(x0 + x * dot, y0 + y * dot, length * dot, dot)
      }
    })
  } else {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    lines.forEach((line, index) => {
      ctx.fillText(
        line,
        Math.round(centerX / ratio),
        Math.round(firstLine / ratio + lineHeight * (index + 0.5)),
      )
    })
  }
  ctx.restore()
  return { left: layout.x, right: layout.x + layout.shape.columns * layout.cell }
}
