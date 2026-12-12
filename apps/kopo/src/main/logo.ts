// Kopo's logo (temporary): the pixel creature's face, drawn from a grid of
// cells on a transparent background. Used for the tray icon and the Hub
// window. Sizes that are not a whole multiple of the grid are averaged, so the
// small tray icon stays readable instead of losing a row or a column.

// One character per cell: B body, D dark (eyes, mouth), C cheek, . empty.
export const logoCells = [
  '.BBB.BBBBBBBB.BBB.',
  '..BBBBBBBBBBBBBB..',
  '.BBBBBBBBBBBBBBBB.',
  '.BBBBBBBBBBBBBBBB.',
  'BBBBBBBBBBBBBBBBBB',
  'BBBBDDBBBBBBDDBBBB',
  'BBBBDDBBBBBBDDBBBB',
  'BBBBDDBBBBBBDDBBBB',
  'BBBBBBBBBBBBBBBBBB',
  'BCCBBBBBBBBBBBBCCB',
  '.BBBBBBDBBDBBBBBB.',
  '.BBBBBBBDDBBBBBBB.',
  '..BBBBBBBBBBBBBB..',
  '.....BBBBBBBB.....',
] as const

// Same colours as the pixel skin.
export const logoColors: Record<string, readonly [number, number, number]> = {
  B: [0xb9, 0xa6, 0xf0],
  D: [0x2a, 0x21, 0x40],
  C: [0xf2, 0x8a, 0xaa],
}

const gridWidth = logoCells[0].length
const gridHeight = logoCells.length
// The face sits in a square as wide as it is, centred.
const side = gridWidth
const top = (side - gridHeight) / 2

// Samples per pixel along each axis.
const samples = 8

function cellAt(x: number, y: number): readonly [number, number, number] | undefined {
  const column = Math.floor(x)
  const row = Math.floor(y - top)
  return logoColors[logoCells[row]?.[column] ?? '.']
}

// The logo as `size` x `size` BGRA pixels with premultiplied alpha, the
// format nativeImage.createFromBitmap expects.
export function logoBitmap(size: number): Buffer {
  const pixels = Buffer.alloc(size * size * 4)
  const scale = side / size
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const color = cellAt(
            (px + (sx + 0.5) / samples) * scale,
            (py + (sy + 0.5) / samples) * scale,
          )
          if (!color) continue
          r += color[0]
          g += color[1]
          b += color[2]
          a += 255
        }
      }
      const n = samples * samples
      const i = (py * size + px) * 4
      pixels[i] = Math.round(b / n)
      pixels[i + 1] = Math.round(g / n)
      pixels[i + 2] = Math.round(r / n)
      pixels[i + 3] = Math.round(a / n)
    }
  }
  return pixels
}
