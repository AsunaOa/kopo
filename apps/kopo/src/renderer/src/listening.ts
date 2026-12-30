// The "listening" activity (the microphone is open): three small pixel
// arcs beside Kopo's head, coming in one after the other towards it while it
// leans that way. Works with any skin. What shows when is pure.

import type { Vec } from '../../shared/geometry'

const colors = { ink: '#2a2140', near: '#fbf8ff', far: '#b9a6f0' }

// Seconds each arc leads, from the farthest to the nearest, then a rest.
const stepTime = 0.22
const restSteps = 1

// How many arcs there are, and how tall each is in cells, nearest first.
const heights = [3, 5, 7] as const

// Which arc is the bright one right now: 2 is the farthest, 0 the nearest,
// undefined during the rest.
export function brightArc(time: number): number | undefined {
  const steps = heights.length + restSteps
  const step = Math.floor(time / stepTime)
  const at = ((step % steps) + steps) % steps
  return at < heights.length ? heights.length - 1 - at : undefined
}

// The cells of an arc, `height` tall, open towards Kopo at x = 0 when it is
// on its right: ends one cell nearer than the middle.
export function arcCells(height: number): [number, number][] {
  const half = (height - 1) / 2
  return Array.from({ length: height }, (_, i) => [i === 0 || i === height - 1 ? 0 : 1, i - half])
}

// `ear` is the edge of Kopo's body on that side, halfway up its head.
export function drawListening(
  ctx: CanvasRenderingContext2D,
  ear: Vec,
  side: -1 | 1,
  time: number,
  cell: number,
): void {
  const ratio = ctx.getTransform().a || 1
  const size = Math.max(1, Math.round(cell * ratio))
  const x0 = Math.round(ear.x * ratio)
  const y0 = Math.round(ear.y * ratio)
  const box = (x: number, y: number, grow: number, color: string) => {
    ctx.fillStyle = color
    const left = side === 1 ? x0 + x * size : x0 - (x + 1) * size
    ctx.fillRect(left - grow, y0 + y * size - grow, size + grow * 2, size + grow * 2)
  }
  const bright = brightArc(time)
  // A thin dark edge, so the arcs show on any wallpaper.
  const edge = Math.max(1, Math.round(size / 2))
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  for (const pass of ['edge', 'fill'] as const) {
    heights.forEach((height, i) => {
      const color = pass === 'edge' ? colors.ink : i === bright ? colors.near : colors.far
      for (const [x, y] of arcCells(height)) {
        box(2 + i * 4 + x, y - 0.5, pass === 'edge' ? edge : 0, color)
      }
    })
  }
  ctx.restore()
}
