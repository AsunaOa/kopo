import { describe, expect, it } from 'vitest'
import {
  encodeWav,
  isRecording,
  isSilent,
  keyPress,
  type KeyPress,
  levelOf,
  listenRate,
  maxWavBytes,
  pressTalk,
  releaseTalk,
  tapMs,
} from './listen'

const tone = (seconds: number, volume: number) =>
  Float32Array.from({ length: listenRate * seconds }, (_, i) => volume * Math.sin(i * 0.2))

describe('recordings', () => {
  it('writes a WAV every provider reads', () => {
    const wav = encodeWav(Float32Array.from([0, 1, -1, 2, Number.NaN]))
    const view = new DataView(wav.buffer)
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe('RIFF')
    expect(view.getUint32(4, true)).toBe(wav.length - 8)
    expect(view.getUint32(24, true)).toBe(16_000)
    expect(view.getUint32(40, true)).toBe(10)
    const samples = [0, 1, 2, 3, 4].map((i) => view.getInt16(44 + i * 2, true))
    // Too loud is clipped, and nonsense is silence.
    expect(samples).toEqual([0, 32767, -32767, 32767, 0])
  })

  it('only takes such a WAV from the page', () => {
    const wav = encodeWav(tone(0.5, 0.3))
    expect(isRecording(wav)).toBe(true)
    // As it comes out of a larger buffer.
    const shifted = new Uint8Array(wav.length + 7)
    shifted.set(wav, 7)
    expect(isRecording(shifted.subarray(7))).toBe(true)
    expect(isRecording(encodeWav(new Float32Array(0)))).toBe(false)
    expect(isRecording(new Uint8Array(500))).toBe(false)
    expect(isRecording(new Uint8Array(maxWavBytes + 1))).toBe(false)
    expect(isRecording('RIFF')).toBe(false)
    const fast = encodeWav(tone(0.5, 0.3))
    new DataView(fast.buffer).setUint32(24, 48_000, true)
    expect(isRecording(fast)).toBe(false)
  })

  it('tells speech from silence', () => {
    expect(isSilent(new Float32Array(listenRate))).toBe(true)
    expect(isSilent(tone(1, 0.002))).toBe(true)
    expect(isSilent(tone(1, 0.05))).toBe(false)
    // One click is not speech.
    const click = new Float32Array(listenRate)
    click[8000] = 1
    expect(isSilent(click)).toBe(true)
  })

  it('gives the bars a level from 0 to 1', () => {
    expect(levelOf(new Float32Array(100))).toBe(0)
    expect(levelOf(new Float32Array(0))).toBe(0)
    expect(levelOf(tone(0.1, 0.05))).toBeGreaterThan(0.2)
    expect(levelOf(tone(0.1, 1))).toBe(1)
  })
})

describe('push to talk', () => {
  it('sends when a held press is let go', () => {
    const down = pressTalk({ mode: 'off' }, 1000)
    expect(down.do).toBe('start')
    expect(releaseTalk(down.state, 1000 + tapMs)).toEqual({ state: { mode: 'off' }, do: 'send' })
  })

  it('stays on after a tap, until the next press', () => {
    const down = pressTalk({ mode: 'off' }, 1000)
    const up = releaseTalk(down.state, 1100)
    expect(up).toEqual({ state: { mode: 'open' } })
    expect(pressTalk(up.state, 5000)).toEqual({ state: { mode: 'off' }, do: 'send' })
    expect(releaseTalk({ mode: 'off' }, 5100)).toEqual({ state: { mode: 'off' } })
  })

  it('does not take key repeats for presses', () => {
    let last: KeyPress | undefined
    const presses = [1000, 1500, 1533, 1566, 3000, 3900, 4200].filter((now) => {
      const step = keyPress(last, now)
      last = step.last
      return step.pressed
    })
    // Held from 1000 to 1566, then pressed again; a very quick second press
    // looks like a repeat, a third one does not.
    expect(presses).toEqual([1000, 3000, 4200])
  })
})
