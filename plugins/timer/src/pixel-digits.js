// Digits and a colon drawn as pixel art, in the same shapes as the font of
// Kopo's speech bubbles, for the big clock in the panel. Every digit is four
// pixels wide (the 1 is centred) so the clock does not shift as it counts.

/** @type {Record<string, string[]>} */
const glyphs = {
  0: ['.##.', '#..#', '#.##', '##.#', '#..#', '#..#', '.##.'],
  1: ['.#..', '##..', '.#..', '.#..', '.#..', '.#..', '###.'],
  2: ['.##.', '#..#', '...#', '..#.', '.#..', '#...', '####'],
  3: ['###.', '...#', '...#', '.##.', '...#', '...#', '###.'],
  4: ['#..#', '#..#', '#..#', '####', '...#', '...#', '...#'],
  5: ['####', '#...', '###.', '...#', '...#', '#..#', '.##.'],
  6: ['.##.', '#...', '#...', '###.', '#..#', '#..#', '.##.'],
  7: ['####', '...#', '...#', '..#.', '.#..', '.#..', '.#..'],
  8: ['.##.', '#..#', '#..#', '.##.', '#..#', '#..#', '.##.'],
  9: ['.##.', '#..#', '#..#', '.###', '...#', '...#', '.##.'],
  ':': ['.', '.', '#', '.', '#', '.', '.'],
}

export const digitRows = 7

/**
 * Lit pixels of `text` as [x, y] in font pixels, with one pixel between
 * glyphs, and the width. Characters other than digits and ":" are skipped.
 * @param {string} text
 * @returns {{ width: number, pixels: [number, number][] }}
 */
export function digitPixels(text) {
  /** @type {[number, number][]} */
  const pixels = []
  let x = 0
  for (const char of text) {
    const glyph = glyphs[char]
    if (!glyph) continue
    glyph.forEach((row, y) => {
      for (let column = 0; column < row.length; column++) {
        if (row[column] === '#') pixels.push([x + column, y])
      }
    })
    x += (glyph[0]?.length ?? 0) + 1
  }
  return { width: Math.max(0, x - 1), pixels }
}
