// The "writing" activity (kopo.ui.setActivity, API 1.3): a small pixel
// notepad in front of Kopo and a pencil scribbling on it, for any skin. The
// pencil's path is pure, so it can be tested without a canvas.

import type { Vec } from '../../shared/geometry'

// The notepad in cells: 12 wide, 9 high.
const pad = { columns: 12, rows: 9 }
// Seconds to write one line; three lines, then a short pause.
const lineTime = 0.9
const pauseTime = 0.5

const colors = {
  ink: '#2a2140',
  paper: '#fbf8ff',
  line: '#b9a6f0',
  wood: '#f2d3a6',
  body: '#f6c453',
  eraser: '#f0a6bd',
}

// Where the pencil tip is on the notepad, in cells from its top left, and
// how much of each line is written so far (0 to 1).
export function pencilAt(time: number): { tip: Vec; written: [number, number, number] } {
  const cycle = 3 * lineTime + pauseTime
  const t = ((time % cycle) + cycle) % cycle
  const line = Math.min(2, Math.floor(t / lineTime))
  const along = t >= 3 * lineTime ? 1 : (t - line * lineTime) / lineTime
  const written: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < 3; i++) written[i] = i < line ? 1 : i === line ? along : 0
  if (t >= 3 * lineTime) written[2] = 1
  const width = pad.columns - 3
  // A small up and down, as when writing letters.
  const wiggle = Math.round(Math.sin(along * Math.PI * 7) * 0.6)
  return { tip: { x: 2 + along * width, y: 2.5 + line * 2 + wiggle * 0.5 }, written }
}

// `feet` is Kopo's bottom centre; `side` is where the notepad goes (the way
// Kopo faces); `cell` the size of a pixel in CSS pixels.
export function drawWriting(
  ctx: CanvasRenderingContext2D,
  feet: Vec,
  kopoWidth: number,
  side: -1 | 1,
  time: number,
  cell: number,
): void {
  const ratio = ctx.getTransform().a || 1
  const size = Math.max(1, Math.round(cell * ratio))
  const width = pad.columns * size
  const height = pad.rows * size
  const centre = (feet.x + side * (kopoWidth / 2 + 2)) * ratio
  const left = Math.round(centre - width / 2)
  const top = Math.round(feet.y * ratio - height)
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(left + x * size, top + y * size, w * size, h * size)
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  // The notepad: outline, paper, and the lines written so far.
  box(1, 0, pad.columns - 2, pad.rows, colors.ink)
  box(0, 1, pad.columns, pad.rows - 2, colors.ink)
  box(1, 1, pad.columns - 2, pad.rows - 2, colors.paper)
  const { tip, written } = pencilAt(time)
  written.forEach((amount, line) => {
    const length = Math.round(amount * (pad.columns - 3))
    if (length > 0) box(2, 2.5 + line * 2, length, 1, colors.line)
  })
  // The pencil, leaning, its tip on the paper.
  const px = (x: number, y: number, color: string) =>
    box(Math.round(tip.x) + x, Math.round(tip.y) + y, 1, 1, color)
  px(0, 0, colors.ink)
  px(1, -1, colors.wood)
  px(2, -2, colors.body)
  px(3, -3, colors.body)
  px(4, -4, colors.body)
  px(5, -5, colors.eraser)
  ctx.restore()
}
