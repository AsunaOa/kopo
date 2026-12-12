import { describe, expect, it } from 'vitest'
import { bubbleDuration, wrapText } from './bubble'

// One unit per character keeps the tests readable.
const measure = (text: string) => text.length

describe('bubbleDuration', () => {
  it('grows with the text, within limits', () => {
    expect(bubbleDuration('Hi')).toBe(2500)
    expect(bubbleDuration('x'.repeat(50))).toBe(4500)
    expect(bubbleDuration('x'.repeat(200))).toBe(10000)
  })
})

describe('wrapText', () => {
  it('keeps short text on one line', () => {
    expect(wrapText('Hello there', 20, measure)).toEqual(['Hello there'])
  })

  it('breaks between words', () => {
    expect(wrapText('Time is up, take a short break', 12, measure)).toEqual([
      'Time is up,',
      'take a short',
      'break',
    ])
  })

  it('collapses spaces and trims', () => {
    expect(wrapText('  a   b  ', 10, measure)).toEqual(['a b'])
    expect(wrapText('   ', 10, measure)).toEqual([])
  })

  it('cuts words longer than a line', () => {
    expect(wrapText('ok abcdefghijkl', 5, measure)).toEqual(['ok', 'abcde', 'fghij', 'kl'])
  })

  it('ends with an ellipsis when there are too many lines', () => {
    expect(wrapText('one two three four five six', 5, measure, 3)).toEqual(['one', 'two', 'thre…'])
  })
})
