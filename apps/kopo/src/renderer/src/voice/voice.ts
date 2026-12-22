// Plays Kopo's babble (shared/assistant/babble.ts) with Web Audio: each
// syllable is a buzz through two resonances, like a tiny throat. Everything
// is made here; there is no sound file.

import {
  createBabbler,
  mouthRest,
  type Babbler,
  type Syllable,
} from '../../../shared/assistant/babble'
import type { VoiceVolume } from '../../../shared/assistant/settings'

const gains: Record<VoiceVolume, number> = { low: 0.1, medium: 0.22, high: 0.45 }

export interface Voice {
  // More words of the reply.
  push(text: string): void
  // The reply is complete: says the last words.
  end(): void
  // Silent at once.
  stop(): void
  setVolume(volume: VoiceVolume): void
}

export function createVoice(
  volume: VoiceVolume,
  onTalking: (talking: boolean) => void = () => undefined,
): Voice {
  let level = volume
  let context: AudioContext | undefined
  let output: GainNode | undefined
  let babbler: Babbler = createBabbler()
  // When the last syllable planned starts, in the context's time.
  let at = 0
  // Seconds the mouth stays open, as [from, to] in the context's time.
  let spans: [number, number][] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let talking = false

  function open(): { context: AudioContext; output: GainNode } {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    if (!output) {
      output = context.createGain()
      output.gain.value = gains[level]
      output.connect(context.destination)
    }
    return { context, output }
  }

  function setTalking(value: boolean): void {
    if (value === talking) return
    talking = value
    onTalking(value)
  }

  // Opens and closes the mouth as the planned sounds go by.
  function follow(): void {
    clearTimeout(timer)
    timer = undefined
    if (!context) return
    const now = context.currentTime
    spans = spans.filter(([, to]) => to > now)
    const next = spans[0]
    if (!next) {
      setTalking(false)
      // Nothing left to say: let the sound card rest.
      timer = setTimeout(() => void context?.suspend(), 500)
      return
    }
    const inside = next[0] <= now
    setTalking(inside)
    timer = setTimeout(follow, Math.max(10, ((inside ? next[1] : next[0]) - now) * 1000))
  }

  function play(syllables: Syllable[]): void {
    if (syllables.length === 0) return
    const audio = open()
    // The words came late (a slow stream): go on from now.
    const soon = audio.context.currentTime + 0.05
    syllables.forEach((syllable, i) => {
      at += syllable.after
      if (i === 0) at = Math.max(at, soon)
      sound(audio.context, audio.output, syllable, at)
      const end = at + syllable.length
      const last = spans.at(-1)
      if (last && at - last[1] < mouthRest) last[1] = end
      else spans.push([at, end])
    })
    follow()
  }

  return {
    push: (text) => play(babbler.push(text)),
    end() {
      play(babbler.end())
      babbler = createBabbler()
    },
    stop() {
      babbler = createBabbler()
      // Sounds already planned go nowhere.
      output?.disconnect()
      output = undefined
      at = 0
      spans = []
      follow()
      setTalking(false)
    },
    setVolume(next) {
      level = next
      if (output) output.gain.value = gains[next]
    },
  }
}

function sound(context: AudioContext, output: AudioNode, syllable: Syllable, at: number): void {
  const { length, pitch, formants, strength } = syllable
  const source = context.createOscillator()
  source.type = 'sawtooth'
  // A small dip at the end makes each one sound like a syllable, not a beep.
  source.frequency.setValueAtTime(pitch * 1.06, at)
  source.frequency.exponentialRampToValueAtTime(pitch * 0.94, at + length)
  const envelope = context.createGain()
  envelope.gain.setValueAtTime(0, at)
  envelope.gain.linearRampToValueAtTime(strength, at + 0.008)
  envelope.gain.setValueAtTime(strength, at + length * 0.55)
  envelope.gain.linearRampToValueAtTime(0, at + length)
  for (const frequency of formants) {
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 3
    source.connect(filter)
    filter.connect(envelope)
  }
  envelope.connect(output)
  source.start(at)
  source.stop(at + length + 0.01)
  source.onended = () => envelope.disconnect()
}
