// Kopo's voice: not words but a babble, one short pitched syllable per
// letter, with rests that follow the text. This file turns text into sounds
// to play (when, how high, how long); renderer/src/voice plays them. Pure.

export interface Syllable {
  // Seconds after the previous syllable started.
  after: number
  // Seconds it lasts.
  length: number
  // Hz.
  pitch: number
  // The two resonances that give a vowel its colour, in Hz.
  formants: readonly [number, number]
  // 0 to 1. Consonants are softer than vowels.
  strength: number
}

export const babbleTiming = {
  letter: 0.058,
  // Added before the next letter.
  space: 0.035,
  comma: 0.13,
  sentence: 0.24,
} as const

// A rest at least this long closes the mouth.
export const mouthRest = 0.12

// Letters spoken in one reply. Past it, Kopo ends its sentence and lets the
// user read the rest in peace.
export const maxSpokenLetters = 300
// If that sentence never ends.
export const maxSpokenOverrun = 120

const basePitch = 430
// Steps of a major pentatonic scale, in semitones: any order sounds cheerful.
const scale = [0, 2, 4, 7, 9] as const

const vowels: Record<string, readonly [number, number]> = {
  a: [850, 1500],
  e: [560, 2100],
  i: [360, 2700],
  o: [520, 1050],
  u: [380, 1250],
  y: [370, 2400],
}
const consonant: readonly [number, number] = [450, 1700]

// "É" sounds like "e". Letters of other scripts are kept as they are.
function plain(char: string): string {
  return char.normalize('NFD').charAt(0).toLowerCase()
}

const isSound = (char: string) => /[\p{L}\p{N}]/u.test(char)

// How much higher the letter is, from its place in a word: a small melody
// that is always the same for the same letter.
function step(letter: string): number {
  return scale[(letter.codePointAt(0) ?? 0) % scale.length] ?? 0
}

export interface Babbler {
  // More text of the reply. Returns what can be said already: the last word
  // waits, since it may turn out to end a question or be cut in two.
  push(text: string): Syllable[]
  // The text is complete: the words still waiting.
  end(): Syllable[]
}

export function createBabbler(): Babbler {
  let waiting = ''
  // The rest due before the next letter.
  let rest = 0
  let spoken = 0
  let quiet = false
  let previous = 0

  function say(text: string): Syllable[] {
    const out: Syllable[] = []
    const chars = [...text]
    // The last letters of a question go up.
    const rising = new Set<number>()
    chars.forEach((char, i) => {
      if (char !== '?') return
      for (let j = i - 1, found = 0; j >= 0 && found < 4; j--) {
        if (!isSound(chars[j] ?? '')) continue
        rising.add(j)
        found++
      }
    })
    chars.forEach((char, i) => {
      if (quiet) return
      if (!isSound(char)) {
        if (/[.!?…\n]/.test(char)) {
          rest = Math.max(rest, babbleTiming.sentence)
          if (spoken >= maxSpokenLetters) quiet = true
        } else if (/[,;:)—–]/.test(char)) rest = Math.max(rest, babbleTiming.comma)
        else if (/\s/.test(char)) rest = Math.max(rest, babbleTiming.space)
        return
      }
      const letter = plain(char)
      const vowel = vowels[letter]
      const semitones = step(letter) + (rising.has(i) ? 5 : 0)
      out.push({
        after: previous + rest,
        length: vowel ? babbleTiming.letter * 1.25 : babbleTiming.letter,
        pitch: basePitch * 2 ** (semitones / 12),
        formants: vowel ?? consonant,
        strength: vowel ? 1 : 0.6,
      })
      previous = babbleTiming.letter
      rest = 0
      spoken++
      if (spoken >= maxSpokenLetters + maxSpokenOverrun) quiet = true
    })
    return out
  }

  return {
    push(text) {
      waiting += text
      // Up to the start of the last word. A lone "?" or "!" (French puts a
      // space before) belongs to the word before it.
      let cut = 0
      for (const match of waiting.matchAll(/\s+(?=[^\s?!:;»])/gu)) {
        cut = match.index + match[0].length
      }
      const ready = waiting.slice(0, cut)
      waiting = waiting.slice(cut)
      return say(ready)
    },
    end() {
      const last = say(waiting)
      waiting = ''
      return last
    },
  }
}
