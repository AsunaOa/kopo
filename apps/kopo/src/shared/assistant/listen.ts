// Kopo listens: what the chat page (which records) and the main process
// (which sends the recording to the provider) agree on. Pure.
//
// A recording is a plain WAV: 16 kHz, mono, 16 bits. Every provider takes it
// and it is small enough for a minute of speech (under 2 MB).

export const listenRate = 16_000
// Kopo stops by itself after this long, and sends what it heard.
export const maxListenMs = 60_000
// Shorter than this, nobody said anything: a slip of the finger.
export const minListenMs = 350
// A press shorter than this keeps the microphone on until the next press;
// a longer one is "hold to talk".
export const tapMs = 400
// How long Kopo itself is held before it listens, and how far the pointer
// may then move before it is a drag after all.
export const holdMs = 450
export const holdSlack = 24

const headerSize = 44
// A little more than the longest recording, for the last bits.
export const maxWavBytes = headerSize + (listenRate * 2 * (maxListenMs + 2000)) / 1000

function ascii(view: DataView, at: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i))
}

// Samples from -1 to 1, at `listenRate`.
export function encodeWav(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(headerSize + samples.length * 2)
  const view = new DataView(bytes.buffer)
  ascii(view, 0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  ascii(view, 8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, listenRate, true)
  view.setUint32(28, listenRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(view, 36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, i) => {
    const clipped = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0))
    view.setInt16(headerSize + i * 2, Math.round(clipped * 32767), true)
  })
  return bytes
}

// Whether these bytes, sent by the chat page, are such a recording.
export function isRecording(value: unknown): value is Uint8Array<ArrayBuffer> {
  if (!(value instanceof Uint8Array)) return false
  if (value.length <= headerSize || value.length > maxWavBytes) return false
  const text = (at: number, length: number) =>
    String.fromCharCode(...value.subarray(at, at + length))
  const view = new DataView(value.buffer, value.byteOffset, value.byteLength)
  return (
    text(0, 4) === 'RIFF' &&
    text(8, 8) === 'WAVEfmt ' &&
    view.getUint16(22, true) === 1 &&
    view.getUint32(24, true) === listenRate &&
    view.getUint16(34, true) === 16
  )
}

// Speech has loud moments. A recording without any is silence or a muted
// microphone, and is not worth sending: models make words up for silence.
export function isSilent(samples: Float32Array): boolean {
  const window = Math.round(listenRate * 0.03)
  let loud = 0
  for (let at = 0; at + window <= samples.length; at += window) {
    let sum = 0
    for (let i = at; i < at + window; i++) sum += (samples[i] ?? 0) ** 2
    if (Math.sqrt(sum / window) > 0.006) loud++
  }
  // About a tenth of a second in all.
  return loud < 4
}

// A level from 0 to 1 for the bars, from raw samples. Speech is quiet next
// to what a microphone can take, so it is raised.
export function levelOf(samples: Float32Array): number {
  let sum = 0
  for (const sample of samples) sum += sample ** 2
  const rms = Math.sqrt(sum / Math.max(1, samples.length))
  return Math.min(1, Math.sqrt(rms) * 1.8)
}

// Hold to talk, or press once to start and again to send.
//   off    not listening
//   held   listening, the key or button is down
//   open   listening until the next press
export type TalkState = { mode: 'off' } | { mode: 'held'; since: number } | { mode: 'open' }

export type TalkStep = { state: TalkState; do?: 'start' | 'send' }

export function pressTalk(state: TalkState, now: number): TalkStep {
  if (state.mode === 'off') return { state: { mode: 'held', since: now }, do: 'start' }
  return { state: { mode: 'off' }, do: 'send' }
}

export function releaseTalk(state: TalkState, now: number): TalkStep {
  if (state.mode !== 'held') return { state }
  if (now - state.since < tapMs) return { state: { mode: 'open' } }
  return { state: { mode: 'off' }, do: 'send' }
}

// What the main process tells the chat page: the user pressed or let go of
// Kopo ("kopo") or of the shortcut's keys ("key"), or it was no talk after
// all (Kopo is being carried).
export interface TalkCommand {
  type: 'press' | 'release' | 'cancel'
  from: 'kopo' | 'key'
  // Milliseconds since 1970: the page may only get it once it has loaded.
  at: number
}

// A global shortcut fires again and again while its keys are held: after up
// to a second at first, then many times a second. Those are not new presses.
export interface KeyPress {
  at: number
  repeating: boolean
}

export function keyPress(
  last: KeyPress | undefined,
  now: number,
): { pressed: boolean; last: KeyPress } {
  const repeat = last !== undefined && now - last.at < (last.repeating ? 250 : 1100)
  return { pressed: !repeat, last: { at: now, repeating: repeat } }
}
