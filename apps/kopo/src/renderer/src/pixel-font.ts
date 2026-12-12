// A small pixel font for speech bubbles, drawn from rules like the pixel
// skin, so no font file is needed. Tall capitals, round lowercase letters,
// digits, common punctuation, and accented letters built from a base letter
// and a mark (é, à, ç, ï, ñ...). Text with a character it does not know is
// left to the system font.
//
// A line is 11 font pixels high: rows 0-1 hold accents on capitals, capitals
// and tall letters start at row 2, small letters at row 4, the baseline is
// under row 8 and rows 9-10 hold descenders.

export const lineRows = 11
// Font pixels between two glyphs.
const spacing = 1

interface Glyph {
  width: number
  // Lit pixels as [x, y] in the line box.
  pixels: [number, number][]
}

// "top|row/row/row": rows of the glyph from row `top` down, "#" lit.
function parse(source: string): Glyph {
  const [top = '0', body = ''] = source.split('|')
  const rows = body.split('/')
  const pixels: [number, number][] = []
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') pixels.push([x, Number(top) + y])
  })
  return { width: Math.max(...rows.map((row) => row.length)), pixels }
}

const sources: Record<string, string> = {
  A: '2|.###./#...#/#...#/#####/#...#/#...#/#...#',
  B: '2|####./#...#/#...#/####./#...#/#...#/####.',
  C: '2|.###./#...#/#..../#..../#..../#...#/.###.',
  D: '2|####./#...#/#...#/#...#/#...#/#...#/####.',
  E: '2|#####/#..../#..../####./#..../#..../#####',
  F: '2|#####/#..../#..../####./#..../#..../#....',
  G: '2|.###./#...#/#..../#.###/#...#/#...#/.####',
  H: '2|#...#/#...#/#...#/#####/#...#/#...#/#...#',
  I: '2|###/.#./.#./.#./.#./.#./###',
  J: '2|..###/...#./...#./...#./#..#./#..#./.##..',
  K: '2|#...#/#..#./#.#../##.../#.#../#..#./#...#',
  L: '2|#..../#..../#..../#..../#..../#..../#####',
  M: '2|#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
  N: '2|#...#/##..#/#.#.#/#..##/#...#/#...#/#...#',
  O: '2|.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '2|####./#...#/#...#/####./#..../#..../#....',
  Q: '2|.###./#...#/#...#/#...#/#.#.#/#..#./.##.#',
  R: '2|####./#...#/#...#/####./#.#../#..#./#...#',
  S: '2|.###./#...#/#..../.###./....#/#...#/.###.',
  T: '2|#####/..#../..#../..#../..#../..#../..#..',
  U: '2|#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '2|#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
  W: '2|#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#',
  X: '2|#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '2|#...#/#...#/.#.#./..#../..#../..#../..#..',
  Z: '2|#####/....#/...#./..#../.#.../#..../#####',
  a: '4|.###/...#/.###/#..#/.###',
  b: '2|#.../#.../###./#..#/#..#/#..#/###.',
  c: '4|.###/#.../#.../#.../.###',
  d: '2|...#/...#/.###/#..#/#..#/#..#/.###',
  e: '4|.##./#..#/####/#.../.###',
  f: '2|..##/.#../###./.#../.#../.#../.#..',
  g: '4|.###/#..#/#..#/#..#/.###/...#/###.',
  h: '2|#.../#.../###./#..#/#..#/#..#/#..#',
  i: '2|#/./#/#/#/#/#',
  j: '2|..#/.../..#/..#/..#/..#/..#/..#/##.',
  k: '2|#.../#.../#..#/#.#./##../#.#./#..#',
  l: '2|#./#./#./#./#./#./.#',
  m: '4|##.#./#.#.#/#.#.#/#.#.#/#.#.#',
  n: '4|###./#..#/#..#/#..#/#..#',
  o: '4|.##./#..#/#..#/#..#/.##.',
  p: '4|###./#..#/#..#/#..#/###./#.../#...',
  q: '4|.###/#..#/#..#/#..#/.###/...#/...#',
  r: '4|#.##/##../#.../#.../#...',
  s: '4|.###/#.../.##./...#/###.',
  t: '2|.#../.#../###./.#../.#../.#../..##',
  u: '4|#..#/#..#/#..#/#..#/.###',
  v: '4|#...#/#...#/.#.#./.#.#./..#..',
  w: '4|#...#/#...#/#.#.#/#.#.#/.#.#.',
  x: '4|#..#/#..#/.##./#..#/#..#',
  y: '4|#..#/#..#/#..#/#..#/.###/...#/###.',
  z: '4|####/...#/.##./#.../####',
  // Dotless i and j, for accents.
  ı: '4|#/#/#/#/#',
  ȷ: '4|..#/..#/..#/..#/..#/..#/##.',
  '0': '2|.##./#..#/#.##/##.#/#..#/#..#/.##.',
  '1': '2|.#./##./.#./.#./.#./.#./###',
  '2': '2|.##./#..#/...#/..#./.#../#.../####',
  '3': '2|###./...#/...#/.##./...#/...#/###.',
  '4': '2|#..#/#..#/#..#/####/...#/...#/...#',
  '5': '2|####/#.../###./...#/...#/#..#/.##.',
  '6': '2|.##./#.../#.../###./#..#/#..#/.##.',
  '7': '2|####/...#/...#/..#./.#../.#../.#..',
  '8': '2|.##./#..#/#..#/.##./#..#/#..#/.##.',
  '9': '2|.##./#..#/#..#/.###/...#/...#/.##.',
  ' ': '0|...',
  '.': '8|#',
  ',': '8|#/#',
  '!': '2|#/#/#/#/#/./#',
  '?': '2|.##./#..#/...#/..#./.#../..../.#..',
  ':': '5|#/./././#',
  ';': '5|#/./././#/#',
  "'": '2|#/#',
  '"': '2|#.#/#.#',
  '-': '6|###',
  '+': '5|.#./###/.#.',
  '=': '5|###/.../###',
  '(': '2|.#/#./#./#./#./#./.#',
  ')': '2|#./.#/.#/.#/.#/.#/#.',
  '/': '2|...#/..#./..#./.#../.#../#.../#...',
  '%': '2|##..#/##.#./...#./..#../.#.../.#.##/#..##',
  '*': '3|#.#/.#./#.#',
  '…': '8|#.#.#',
  '«': '5|.#.#/#.#./.#.#',
  '»': '5|#.#./.#.#/#.#.',
}

const marks: Record<string, string[]> = {
  '́': ['.#', '#.'],
  '̀': ['#.', '.#'],
  '̂': ['.#.', '#.#'],
  '̈': ['#.#', '...'],
  '̃': ['.#.#', '#.#.'],
}

// Characters typed differently but drawn the same.
const aliases: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', ' ': ' ' }

const glyphs = new Map<string, Glyph>()
for (const [char, source] of Object.entries(sources)) glyphs.set(char, parse(source))

// A base letter with one mark above it (or a cedilla under it), from the
// character's decomposed form. Undefined when the font cannot build it.
function compose(char: string): Glyph | undefined {
  const [base = '', mark, ...rest] = [...char.normalize('NFD')]
  if (mark === undefined || rest.length > 0) return undefined
  if (mark === '̧') {
    const letter = glyphs.get(base)
    if (base !== 'c' && base !== 'C') return undefined
    if (!letter) return undefined
    const center = Math.floor(letter.width / 2)
    const tail: [number, number][] = [
      [center, 9],
      [center - 1, 10],
    ]
    return { width: letter.width, pixels: [...letter.pixels, ...tail] }
  }
  const shape = marks[mark]
  const letter = glyphs.get(base === 'i' ? 'ı' : base === 'j' ? 'ȷ' : base)
  if (!shape || !letter) return undefined
  const markWidth = shape[0]?.length ?? 0
  const width = Math.max(letter.width, markWidth)
  const shiftLetter = Math.floor((width - letter.width) / 2)
  const shiftMark = Math.floor((width - markWidth) / 2)
  // Capitals take their accent in rows 0-1, small letters in rows 2-3.
  const top = base === base.toUpperCase() && base !== base.toLowerCase() ? 0 : 2
  const pixels: [number, number][] = letter.pixels.map(([x, y]) => [x + shiftLetter, y])
  shape.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') pixels.push([x + shiftMark, top + y])
  })
  return { width, pixels }
}

function glyphFor(char: string): Glyph | undefined {
  const known = glyphs.get(aliases[char] ?? char)
  if (known) return known
  const built = compose(char)
  if (built) glyphs.set(char, built)
  return built
}

// Whether every character of the text can be drawn with this font.
export function canDrawPixelText(text: string): boolean {
  return [...text].every((char) => glyphFor(char) !== undefined)
}

// Width of the text in font pixels (0 for an empty text).
export function pixelTextWidth(text: string): number {
  const chars = [...text]
  if (chars.length === 0) return 0
  let width = 0
  for (const char of chars) width += (glyphFor(char)?.width ?? 0) + spacing
  return width - spacing
}

// The lit pixels of a line of text, merged into runs along each row:
// [x, y, length] in font pixels, x from the left of the text.
export function pixelTextRuns(text: string): [number, number, number][] {
  const lit = new Set<string>()
  let width = 0
  let left = 0
  for (const char of text) {
    const glyph = glyphFor(char)
    if (!glyph) continue
    for (const [x, y] of glyph.pixels) lit.add(`${left + x},${y}`)
    left += glyph.width + spacing
    width = left
  }
  const runs: [number, number, number][] = []
  for (let y = 0; y < lineRows; y++) {
    let x = 0
    while (x < width) {
      if (!lit.has(`${x},${y}`)) {
        x++
        continue
      }
      let end = x + 1
      while (lit.has(`${end},${y}`)) end++
      runs.push([x, y, end - x])
      x = end
    }
  }
  return runs
}
