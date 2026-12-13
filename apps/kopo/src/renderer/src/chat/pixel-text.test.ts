import { describe, expect, it } from 'vitest'
import { pixelTextWidth } from '../pixel-font'
import { paragraphsOf, pixelLines } from './pixel-text'

describe('chat text', () => {
  it('keeps line breaks and drops Markdown marks', () => {
    expect(paragraphsOf('## Title\r\n**bold** and `code`\n\nend')).toEqual([
      'Title',
      'bold and code',
      '',
      'end',
    ])
  })

  it('wraps to the width, without losing words', () => {
    const text = 'Hmm, bonne question ! Je réfléchis avec mes petites oreilles.'
    const lines = pixelLines(text, 120, 2)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).toBe(text)
    for (const line of lines) expect(pixelTextWidth(line) * 2).toBeLessThanOrEqual(120)
  })

  it('never starts a line with French high punctuation', () => {
    const text = 'On réessaie dans un instant ? Oui : « vraiment » !'
    // From the width of the longest glued word up.
    for (let width = 200; width < 600; width += 7) {
      const lines = pixelLines(text, width, 2)
      expect(lines.join(' ')).toBe(text)
      for (const line of lines) expect(line).not.toMatch(/^[?!:;»]/)
    }
  })
})
