// The "thinking" activity (the assistant, before the first words of its
// reply): a small pixel thought cloud beside Kopo's head, with two little
// puffs leading to it and three dots that hop one after the other. Works
// with any skin. The dots' motion is pure, so it can be tested.

import type { Vec } from '../../shared/geometry'

// Seconds for the three dots to hop once each, then a short rest.
const hopTime = 0.28
const restTime = 0.4

const colors = { ink: '#2a2140', cloud: '#fbf8ff', dot: '#7c63c9' }

// How high each dot is lifted right now, in cells (0 or 1).
export function dotLift(time: number): [number, number, number] {
  const cycle = 3 * hopTime + restTime
  const t = ((time % cycle) + cycle) % cycle
  const hopping = Math.floor(t / hopTime)
  return [0, 1, 2].map((i) => (i === hopping ? 1 : 0)) as [number, number, number]
}

// The cloud in cells, 15 wide and 9 high: "#" outline, "." inside.
const cloud = [
  '...#####.......',
  '..#.....###....',
  '.#.........#...',
  '#...........##.',
  '#.............#',
  '#.............#',
  '.#...........#.',
  '..##.......##..',
  '....#######....',
]

// Left edge of the cloud, or undefined when a bubble leaves no room for it.
// `head` is Kopo's centre, `bubble` the box shown above it, if any. All in the
// same unit. Pure.
export function cloudLeft(
  head: number,
  kopoWidth: number,
  side: -1 | 1,
  width: number,
  canvasWidth: number,
  bubble?: { left: number; right: number; gap: number },
): number | undefined {
  let left = head + side * (kopoWidth * 0.42 + width * 0.35) - width / 2
  if (bubble) {
    left =
      side === 1
        ? Math.max(left, bubble.right + bubble.gap)
        : Math.min(left, bubble.left - bubble.gap - width)
    return left < 0 || left + width > canvasWidth ? undefined : left
  }
  // Inside the canvas, even for a Kopo near the window's edge.
  return Math.min(Math.max(0, left), canvasWidth - width)
}

// `head` is the top centre of Kopo; `side` the side the cloud goes on
// (away from where Kopo faces, so it does not hide what Kopo looks at);
// `cell` the size of a pixel in CSS pixels; `bubble` the box
// drawn above Kopo, which the cloud stays beside.
export function drawThinking(
  ctx: CanvasRenderingContext2D,
  head: Vec,
  kopoWidth: number,
  side: -1 | 1,
  time: number,
  cell: number,
  bubble?: { left: number; right: number },
): void {
  const ratio = ctx.getTransform().a || 1
  const size = Math.max(1, Math.round(cell * ratio))
  const columns = cloud[0]?.length ?? 0
  const rows = cloud.length
  const width = columns * size
  const height = rows * size
  const place = cloudLeft(
    head.x * ratio,
    kopoWidth * ratio,
    side,
    width,
    ctx.canvas.width,
    bubble && { left: bubble.left * ratio, right: bubble.right * ratio, gap: size },
  )
  if (place === undefined) return
  const left = Math.round(place)
  const top = Math.round(head.y * ratio - height - 3 * size)
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(left + x * size, top + y * size, w * size, h * size)
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  cloud.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#') box(x, y, 1, 1, colors.ink)
      else if (row[x] === '.' && inside(x, y)) box(x, y, 1, 1, colors.cloud)
    }
  })
  dotLift(time).forEach((lift, i) => box(4 + i * 3, 4 - lift, 2, 2, colors.dot))
  // Two puffs from Kopo's head up to the cloud.
  const puff = (x: number, y: number, n: number) => {
    box(x, y, n, n, colors.ink)
    if (n > 2) box(x + 1, y + 1, n - 2, n - 2, colors.cloud)
  }
  const near = side === 1 ? 1 : columns - 3
  puff(near, rows + 1, 3)
  puff(side === 1 ? near - 2 : near + 3, rows + 3, 2)
  ctx.restore()
}

// Whether a cell is inside the cloud's outline (between two "#" on its row
// and below the top outline in its column).
function inside(x: number, y: number): boolean {
  const row = cloud[y] ?? ''
  const first = row.indexOf('#')
  const last = row.lastIndexOf('#')
  if (x <= first || x >= last) return false
  for (let up = y - 1; up >= 0; up--) if (cloud[up]?.[x] === '#') return true
  return false
}
