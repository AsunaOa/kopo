import type { KopoMode, SkinFrame } from '@kopo/plugin-api'
import { describe, expect, it } from 'vitest'
import { leanShift } from './index'
import { pixelSkinConfig } from './config'
import { buildSprite, type Sprite } from './sprite'

const base: SkinFrame = {
  mode: 'idle',
  facing: 1,
  gaze: { x: 0, y: 0 },
  expression: 'neutral',
  squash: 0,
  motion: { x: 0, y: 0 },
  // A moment with the eyes open and the breath out.
  time: 0.05,
}

// One letter per colour, so the tests can read the sprite as text.
const config = {
  ...pixelSkinConfig,
  colors: {
    body: 'b',
    outline: 'o',
    feet: 'f',
    eye: 'e',
    cheek: 'c',
    mouth: 'm',
    mark: 'k',
    heart: 'h',
  },
}

const sprite = (frame: Partial<SkinFrame> = {}) => buildSprite({ ...base, ...frame }, config)

// One character per pixel, '.' for transparent.
function text(s: Sprite): string[] {
  const rows: string[] = []
  for (let y = 0; y < s.height; y++) {
    let row = ''
    for (let x = 0; x < s.width; x++) row += s.pixels[y * s.width + x] ?? '.'
    rows.push(row)
  }
  return rows
}

function filledRows(s: Sprite): number[] {
  return text(s)
    .map((row, y) => (/[^.]/.test(row) ? y : -1))
    .filter((y) => y >= 0)
}

function bodyWidth(s: Sprite): number {
  return Math.max(...text(s).map((row) => (row.match(/b/g) ?? []).length))
}

describe('talking', () => {
  it('draws a mouth that opens', () => {
    const cells = (mouth?: number) => text(sprite({ mouth })).join('').match(/m/g)?.length ?? 0
    expect(cells(0)).toBe(4)
    expect(text(sprite({ mouth: 0.5 }))).not.toEqual(text(sprite({ mouth: 0 })))
    expect(cells(1)).toBeGreaterThan(cells(0))
    expect(text(sprite({ mouth: undefined }))).toEqual(text(sprite()))
  })
})

describe('buildSprite', () => {
  it('fills the configured grid', () => {
    const s = sprite()
    expect(s.width).toBe(config.grid.width)
    expect(s.height).toBe(config.grid.height)
    expect(s.pixels).toHaveLength(config.grid.width * config.grid.height)
  })

  it('stands on the bottom row and keeps the room above the head free', () => {
    const rows = filledRows(sprite())
    expect(Math.max(...rows)).toBe(config.grid.height - 1)
    expect(Math.min(...rows)).toBeGreaterThan(10)
  })

  it('is symmetric when looking straight ahead', () => {
    for (const row of text(sprite())) expect(row).toBe([...row].reverse().join(''))
  })

  it('uses only the palette, with a closed outline around the body', () => {
    const palette = new Set(Object.values(config.colors))
    const s = sprite()
    for (const color of s.pixels) if (color) expect(palette.has(color)).toBe(true)
    // Every body pixel is surrounded: no body colour touches the outside.
    const rows = text(s)
    rows.forEach((row, y) => {
      ;[...row].forEach((ch, x) => {
        if (ch !== 'b') return
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          expect(rows[y + dy]?.[x + dx]).not.toBe('.')
        }
      })
    })
  })

  it('draws a different face for each expression', () => {
    const faces = (['neutral', 'happy', 'surprised', 'sleepy', 'focused'] as const).map(
      (expression) => text(sprite({ expression })).join('\n'),
    )
    expect(new Set(faces).size).toBe(5)
  })

  it('blinks now and then', () => {
    const open = text(sprite()).join('\n')
    let closedSeen = false
    for (let t = 0; t < 8; t += 0.02) {
      if (text(sprite({ time: t })).join('\n') !== open && !closedSeen) {
        const eyePixels =
          text(sprite({ time: t }))
            .join('')
            .match(/e/g)?.length ?? 0
        if (eyePixels < (open.match(/e/g)?.length ?? 0)) closedSeen = true
      }
    }
    expect(closedSeen).toBe(true)
  })

  it('looks towards the gaze', () => {
    const eyeColumns = (s: Sprite) =>
      text(s).flatMap((row) => [...row].map((ch, x) => (ch === 'e' ? x : -1)).filter((x) => x >= 0))
    const ahead = Math.min(...eyeColumns(sprite()))
    expect(Math.min(...eyeColumns(sprite({ gaze: { x: 1, y: 0 } })))).toBeGreaterThan(ahead)
    expect(Math.min(...eyeColumns(sprite({ gaze: { x: -1, y: 0 } })))).toBeLessThan(ahead)
  })

  it('squashes wide and stretches tall in whole pixels', () => {
    const rest = sprite()
    const squashed = sprite({ squash: 0.25 })
    const stretched = sprite({ squash: -0.25 })
    expect(bodyWidth(squashed)).toBeGreaterThan(bodyWidth(rest))
    expect(Math.min(...filledRows(squashed))).toBeGreaterThan(Math.min(...filledRows(rest)))
    expect(bodyWidth(stretched)).toBeLessThan(bodyWidth(rest))
    expect(Math.min(...filledRows(stretched))).toBeLessThan(Math.min(...filledRows(rest)))
  })

  it('breathes by one pixel', () => {
    const tops = new Set<number>()
    for (let t = 0; t < 3; t += 0.1) tops.add(Math.min(...filledRows(sprite({ time: t }))))
    expect(tops.size).toBe(2)
  })

  it('lifts one foot at a time while walking', () => {
    const bottoms = new Set<string>()
    for (let t = 0; t < 2; t += 0.05)
      bottoms.add(text(sprite({ mode: 'walk', time: t })).at(-1) ?? '')
    // Both feet down, left foot up, right foot up.
    expect(bottoms.size).toBe(3)
  })

  it('shows marks for sleep, petting and surprise', () => {
    const marks = (mode: KopoMode, expression: SkinFrame['expression']) =>
      text(sprite({ mode, expression, time: 0.5 }))
        .join('')
        .match(/[kh]/g)?.length ?? 0
    expect(marks('sleep', 'sleepy')).toBeGreaterThan(0)
    expect(marks('petted', 'happy')).toBeGreaterThan(0)
    expect(marks('surprised', 'surprised')).toBeGreaterThan(0)
    expect(marks('idle', 'neutral')).toBe(0)
  })

  it('stays inside the grid whatever happens', () => {
    for (const mode of [
      'idle',
      'walk',
      'sleep',
      'fall',
      'drag',
      'typing',
      'surprised',
      'petted',
    ] as const) {
      for (const squash of [-0.3, 0, 0.35]) {
        for (let t = 0; t < 3; t += 0.37) {
          const s = sprite({ mode, squash, time: t, gaze: { x: 1, y: -1 } })
          expect(s.pixels).toHaveLength(config.grid.width * config.grid.height)
        }
      }
    }
  })
})

describe('leaning', () => {
  it('moves the head by whole pixels and leaves the feet', () => {
    expect([0, 1, 2].map((up) => Math.abs(leanShift(-1, up)))).toEqual([0, 0, 0])
    expect(leanShift(1, 18)).toBeGreaterThanOrEqual(3)
    expect(leanShift(-1, 18)).toBe(-leanShift(1, 18))
    expect(leanShift(0, 18)).toBe(0)
  })
})
