import { describe, expect, it } from 'vitest'
import {
  babbleTiming,
  createBabbler,
  maxSpokenLetters,
  maxSpokenOverrun,
  type Syllable,
} from './babble'

const all = (text: string): Syllable[] => {
  const babbler = createBabbler()
  return [...babbler.push(text), ...babbler.end()]
}

describe('babble', () => {
  it('says one syllable per letter and nothing for the rest', () => {
    expect(all('Salut !')).toHaveLength(5)
    expect(all('à 3 h')).toHaveLength(3)
    expect(all('... ?! 🎉')).toEqual([])
    expect(all('')).toEqual([])
  })

  it('rests between words, longer at a comma and at the end of a sentence', () => {
    const { letter, space, comma, sentence } = babbleTiming
    expect(all('ab').map((s) => s.after)).toEqual([0, letter])
    expect(all('a b')[1]?.after).toBeCloseTo(letter + space)
    expect(all('a, b')[1]?.after).toBeCloseTo(letter + comma)
    expect(all('a. b')[1]?.after).toBeCloseTo(letter + sentence)
  })

  it('gives a letter the same sound each time, accents aside', () => {
    const [plain, accent] = all('eé')
    expect(accent?.pitch).toBe(plain?.pitch)
    expect(accent?.formants).toEqual(plain?.formants)
    const [vowel, consonant] = all('ab')
    expect(vowel?.strength).toBeGreaterThan(consonant?.strength ?? 1)
  })

  it('goes up at the end of a question, with or without a space before "?"', () => {
    const flat = all('on va la').at(-1)?.pitch ?? 0
    expect(all('on va la?').at(-1)?.pitch).toBeGreaterThan(flat)
    expect(all('on va la ?').at(-1)?.pitch).toBeGreaterThan(flat)
    expect(all('on va la ?')[0]?.pitch).toBe(all('on va la')[0]?.pitch)
  })

  it('says the same whether the text comes whole or in pieces', () => {
    const text = "Coucou ! Tu vas bien ? Moi oui, j'ai fait une sieste.\nEt toi ?"
    for (const size of [1, 2, 3, 7]) {
      const babbler = createBabbler()
      const out: Syllable[] = []
      for (let i = 0; i < text.length; i += size) out.push(...babbler.push(text.slice(i, i + size)))
      out.push(...babbler.end())
      expect(out).toEqual(all(text))
    }
  })

  it('stops after a long text, at the end of a sentence', () => {
    const sentence = 'abcdefghi jklmnopqrs. '
    const said = all(sentence.repeat(60)).length
    expect(said).toBeGreaterThanOrEqual(maxSpokenLetters)
    expect(said).toBeLessThan(maxSpokenLetters + 19)
    // A sentence with no end is cut.
    expect(all('ab '.repeat(1000))).toHaveLength(maxSpokenLetters + maxSpokenOverrun)
  })
})
