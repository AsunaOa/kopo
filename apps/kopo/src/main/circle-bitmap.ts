// Draws an anti-aliased filled circle as raw BGRA pixels with premultiplied alpha,
// the format nativeImage.createFromBitmap expects. Used for the tray icon until
// there is a real one.

export interface Rgb {
  r: number
  g: number
  b: number
}

export function circleBitmap(size: number, color: Rgb): Buffer {
  const pixels = Buffer.alloc(size * size * 4)
  const centre = size / 2
  const radius = size / 2 - 0.5

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x + 0.5 - centre, y + 0.5 - centre)
      const coverage = Math.min(1, Math.max(0, radius - distance + 0.5))
      const i = (y * size + x) * 4
      pixels[i] = Math.round(color.b * coverage)
      pixels[i + 1] = Math.round(color.g * coverage)
      pixels[i + 2] = Math.round(color.r * coverage)
      pixels[i + 3] = Math.round(255 * coverage)
    }
  }

  return pixels
}
