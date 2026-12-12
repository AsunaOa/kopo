import { describe, expect, it } from 'vitest'
import { canDrawPixelText, lineRows, pixelTextRuns, pixelTextWidth } from './pixel-font'

// The text as rows of "#" and ".", to look at in a test.
function render(text: string): string[] {
  const width = pixelTextWidth(text)
  const rows = Array.from({ length: lineRows }, () => Array<string>(width).fill('.'))
  for (const [x, y, length] of pixelTextRuns(text)) {
    for (let i = 0; i < length; i++) rows[y]![x + i] = '#'
  }
  return rows.map((row) => row.join(''))
}

describe('pixel font', () => {
  it('draws letters with one pixel between them', () => {
    expect(render('Hi')).toEqual([
      '.......',
      '.......',
      '#...#.#',
      '#...#..',
      '#...#.#',
      '#####.#',
      '#...#.#',
      '#...#.#',
      '#...#.#',
      '.......',
      '.......',
    ])
  })

  it('knows French text, accents included', () => {
    expect(canDrawPixelText('Bonjour, Ada ! Ça va ? Élégant, où, île, naïf, « hé »…')).toBe(true)
    expect(canDrawPixelText('Hello, world! 1+1=2 (100%) l’été')).toBe(true)
  })

  it('leaves other scripts and emoji to the system font', () => {
    expect(canDrawPixelText('こんにちは')).toBe(false)
    expect(canDrawPixelText('Hi 👋')).toBe(false)
  })

  it('puts accents above small letters and capitals, and a cedilla under c', () => {
    const e = render('é')
    expect(e[2]).toBe('..#.')
    expect(e[3]).toBe('.#..')
    const capital = render('É')
    expect(capital[0]).toBe('..#..')
    expect(capital[2]).toBe('#####')
    expect(render('ç')[9]).toBe('..#.')
  })

  it('uses a dotless i under an accent', () => {
    expect(render('î').slice(2, 5)).toEqual(['.#.', '#.#', '.#.'])
  })

  it('measures what it draws', () => {
    expect(pixelTextWidth('')).toBe(0)
    const text = 'Bonjour !'
    const right = Math.max(...pixelTextRuns(text).map(([x, , length]) => x + length))
    expect(right).toBe(pixelTextWidth(text))
  })
})
