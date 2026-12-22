// Builds the pixel skin's sprite for a frame: a grid of colours, made from a
// few rules (a chubby body, two pointy ears, little feet) plus small pixel
// patterns for the face and the marks. Pure, so it can be tested.
//
// The grid is `config.grid` pixels; Kopo's feet touch its bottom row, centred
// between the two middle columns.

import type { KopoExpression, SkinFrame } from '@kopo/plugin-api'
import { blinkClosure } from '../common/blink'
import type { PixelSkinConfig } from './config'

export interface Sprite {
  width: number
  height: number
  // Row by row, top to bottom. Undefined is transparent.
  pixels: Array<string | undefined>
}

type Pattern = readonly string[]

// '#' takes the colour given when stamping, 'p' is pink (cheek colour).
const eyes: Record<'open' | 'closed' | KopoExpression, Pattern> = {
  open: ['##', '##', '##'],
  closed: ['', '##'],
  neutral: ['##', '##', '##'],
  happy: ['.#.', '#.#'],
  sleepy: ['', '#.#', '.#.'],
  surprised: ['.##.', '####', '####', '.##.'],
  focused: ['', '##', '##'],
}

const mouths: Record<KopoExpression, Pattern> = {
  neutral: ['#..#', '.##.'],
  happy: ['######', '.#pp#.', '..##..'],
  surprised: ['.##.', '#..#', '.##.'],
  sleepy: ['', '.##.'],
  focused: ['', '####'],
}

// While talking: closed, half open, open.
const talkingMouths: readonly Pattern[] = [
  ['', '####'],
  ['.##.', '.##.'],
  ['####', '#pp#', '.##.'],
]

const zMark: Pattern = ['####', '..#.', '.#..', '####']
const heart: Pattern = ['.#.#.', '#####', '.###.', '..#..']
const bang: Pattern = ['#', '#', '#', '', '#']

export function buildSprite(frame: SkinFrame, config: PixelSkinConfig): Sprite {
  const W = config.grid.width
  const H = config.grid.height
  const pixels: Array<string | undefined> = new Array(W * H).fill(undefined)
  const { colors } = config
  const { mode, time, squash, expression } = frame
  const tick = Math.floor(time * config.fps)

  // Columns are addressed from the centre: x = 0 is the first column right of
  // the middle line, x = -1 the first one left of it.
  const column = (x: number) => x + W / 2
  const set = (x: number, y: number, color: string) => {
    const c = column(x)
    if (c < 0 || c >= W || y < 0 || y >= H) return
    pixels[y * W + c] = color
  }
  const get = (x: number, y: number) => {
    const c = column(x)
    if (c < 0 || c >= W || y < 0 || y >= H) return undefined
    return pixels[y * W + c]
  }
  // Stamps a pattern with its top left at (x, y).
  const stamp = (pattern: Pattern, x: number, y: number, color: string, mirror = false) => {
    pattern.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        const ch = row[mirror ? row.length - 1 - dx : dx]
        if (ch === '#') set(x + dx, y + dy, color)
        else if (ch === 'p') set(x + dx, y + dy, colors.cheek)
      }
    })
  }

  // --- Pose, in whole pixels.
  const held = mode === 'drag' || mode === 'fall'
  const asleep = mode === 'sleep'
  const period = asleep ? config.breathing.sleepPeriod : config.breathing.period
  const breathIn = Math.sin((time * Math.PI * 2) / period) > 0.2 ? 1 : 0
  // Squash and stretch in steps: wider and shorter, or thinner and taller.
  const dw = 2 * Math.round(squash * config.body.width * 0.4)
  const dh = -Math.round(squash * config.body.height * 0.8)
  const bodyWidth = Math.max(8, config.body.width + dw)
  const bodyHeight = Math.max(6, config.body.height + dh + breathIn - (asleep ? 1 : 0))

  let leftLift = 0
  let rightLift = 0
  let bob = 0
  if (mode === 'walk') {
    const step = Math.floor(time * config.walk.stepsPerSecond * 2) % 4
    leftLift = step === 0 ? 1 : 0
    rightLift = step === 2 ? 1 : 0
    bob = step % 2 === 0 ? 1 : 0
  }
  // A small wiggle while petted, a sway while carried.
  let shift = 0
  if (mode === 'petted') shift = tick % 2 === 0 ? 1 : -1
  if (mode === 'drag') shift = Math.floor(time * 3) % 2 === 0 ? 0 : 1

  // Dangling legs while off the floor.
  const legs = held ? config.feet.height + 1 : config.feet.height
  const bodyBottom = H - legs - bob
  const bodyTop = bodyBottom - bodyHeight + 1
  const centreY = bodyBottom - (bodyHeight - 1) / 2

  // --- Body: a chubby superellipse, filled, then outlined.
  const a = bodyWidth / 2
  const b = bodyHeight / 2
  const inside = new Set<string>()
  for (let y = bodyTop; y <= bodyBottom; y++) {
    for (let x = -Math.ceil(a); x < Math.ceil(a); x++) {
      const px = (x + 0.5) / a
      const py = (y + 0.5 - (bodyTop + b)) / b
      if (Math.abs(px) ** 2.4 + Math.abs(py) ** 2.4 <= 1) inside.add(`${x + shift},${y}`)
    }
  }
  // Ears: small rounded nubs on top of the body. Each level is a row, from
  // the base up; offsets are from the ear's column, outwards.
  const earLevels = [
    [-1, 0, 1, 2],
    [-1, 0, 1, 2],
    [0, 1],
    [0, 1],
  ]
  const earHeight = config.ears.height + (mode === 'fall' || mode === 'surprised' ? 1 : 0)
  for (const side of [-1, 1] as const) {
    // Carried, the ears flap one after the other.
    const flap = mode === 'drag' && (tick + (side === 1 ? 1 : 0)) % 2 === 0 ? 1 : 0
    const levels = earLevels.slice(0, Math.max(1, earHeight - flap))
    const toX = (offset: number) =>
      side === 1 ? config.ears.spacing + offset + shift : -config.ears.spacing - offset - 1 + shift
    let top = bodyBottom
    for (let y = bodyTop; y <= bodyBottom; y++) {
      if (inside.has(`${toX(0)},${y}`)) {
        top = y
        break
      }
    }
    levels.forEach((offsets, level) => {
      for (const offset of offsets) inside.add(`${toX(offset)},${top - level}`)
    })
  }
  for (const key of inside) {
    const [x, y] = key.split(',').map(Number) as [number, number]
    const edge =
      !inside.has(`${x + 1},${y}`) ||
      !inside.has(`${x - 1},${y}`) ||
      !inside.has(`${x},${y + 1}`) ||
      !inside.has(`${x},${y - 1}`)
    set(x, y, edge ? colors.outline : colors.body)
  }

  // --- Feet, under the body.
  for (const [side, lift] of [
    [-1, leftLift],
    [1, rightLift],
  ] as const) {
    const start =
      side === 1
        ? config.feet.spacing - config.feet.width / 2
        : -config.feet.spacing - config.feet.width / 2
    for (let dy = 0; dy < legs; dy++) {
      const y = H - 1 - dy - lift
      for (let dx = 0; dx < config.feet.width; dx++) {
        const x = start + dx
        if (!get(x, y)) set(x, y, colors.feet)
      }
    }
  }

  // --- Face.
  const gx = Math.round(frame.gaze.x * 1.5) + shift
  const gy = Math.round(frame.gaze.y * 1.2)
  const blinking =
    (expression === 'neutral' || expression === 'surprised' || expression === 'focused') &&
    blinkClosure(time, config.blink.every, config.blink.duration) > 0.5
  const eye = blinking ? eyes.closed : eyes[expression]
  const eyeWidth = Math.max(...eye.map((row) => row.length))
  const eyeTop = Math.round(centreY) + config.eyes.y - 1 + gy
  stamp(eye, config.eyes.spacing - Math.floor(eyeWidth / 2) + gx, eyeTop, colors.eye)
  stamp(eye, -config.eyes.spacing - Math.ceil(eyeWidth / 2) + gx, eyeTop, colors.eye, true)

  const cheekY = Math.round(centreY) + config.cheeks.y + gy
  const cheekWidth = expression === 'happy' ? 3 : 2
  for (let i = 0; i < cheekWidth; i++) {
    set(config.cheeks.spacing - 1 + i + gx, cheekY, colors.cheek)
    set(-config.cheeks.spacing - i + gx, cheekY, colors.cheek)
  }

  const mouth =
    frame.mouth === undefined
      ? mouths[expression]
      : (talkingMouths[Math.min(2, Math.floor(frame.mouth * 3))] ?? mouths[expression])
  const mouthWidth = Math.max(...mouth.map((row) => row.length))
  stamp(mouth, -mouthWidth / 2 + gx, Math.round(centreY) + config.mouth.y + gy, colors.mouth)

  // --- Marks above the head.
  if (asleep) {
    for (let i = 0; i < 2; i++) {
      const t = (time / 3 + i / 2) % 1
      if (t > 0.85) continue
      stamp(zMark, 5 + Math.floor(t * 6), bodyTop - 5 - Math.floor(t * 10), colors.mark)
    }
  }
  if (mode === 'petted') {
    for (let i = 0; i < 2; i++) {
      const t = (time / 1.6 + i / 2) % 1
      if (t > 0.85) continue
      const side = i === 0 ? -1 : 1
      stamp(
        heart,
        side * (6 + Math.floor(t * 4)) - 2,
        bodyTop - 4 - Math.floor(t * 10),
        colors.heart,
      )
    }
  }
  if (mode === 'surprised') stamp(bang, Math.round(a) + 1, bodyTop - 6, colors.mark)

  return { width: W, height: H, pixels }
}
