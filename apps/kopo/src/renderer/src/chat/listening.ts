// Talking to Kopo in the chat: opens the microphone when the user presses
// (the button here, Kopo itself or the shortcut), shows how loud it hears
// them, and hands over the recording when they are done.

import {
  encodeWav,
  isSilent,
  maxListenMs,
  minListenMs,
  pressTalk,
  releaseTalk,
  type TalkState,
  type TalkStep,
} from '../../../shared/assistant/listen'
import { createMicrophone } from './microphone'

// Why nothing was sent.
//   blocked  Windows or Kopo said no to the microphone
//   missing  there is no microphone
//   failed   it did not start, or its sound could not be read
//   short    let go before saying anything
//   silent   nothing but silence
export type ListenProblem = 'blocked' | 'missing' | 'failed' | 'short' | 'silent'

export interface Listening {
  // Shown instead of the text field while Kopo listens.
  readonly meter: HTMLElement
  active(): boolean
  // Listening until the user presses again, not until they let go.
  press(at?: number): void
  release(at?: number): void
  // Closes the microphone; nothing is sent.
  cancel(): void
}

export interface ListeningOptions {
  // About to listen: Kopo stops talking.
  onStart(): void
  // The microphone is open (Kopo leans in) or closed.
  onOpen(open: boolean): void
  onRecording(wav: Uint8Array): void
  onProblem(problem: ListenProblem): void
  // `active` changed.
  onChange(): void
}

const bars = 26
const barEvery = 70

function problemOf(error: unknown): ListenProblem {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing'
  return 'failed'
}

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function createListening(options: ListeningOptions): Listening {
  const microphone = createMicrophone()
  let state: TalkState = { mode: 'off' }
  // Since when sound is coming in; undefined before that.
  let openSince: number | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  const meter = document.createElement('div')
  meter.className = 'meter'
  meter.setAttribute('role', 'status')
  const columns = Array.from({ length: bars }, () => {
    const bar = document.createElement('span')
    bar.className = 'bar'
    return bar
  })
  const time = document.createElement('span')
  time.className = 'time'
  time.setAttribute('aria-hidden', 'true')
  const wave = document.createElement('span')
  wave.className = 'wave'
  wave.setAttribute('aria-hidden', 'true')
  wave.append(...columns)
  meter.append(wave, time)
  let levels: number[] = []

  function drawMeter(): void {
    columns.forEach((bar, i) => {
      // Whole pixels of the chat's pixel art, one at least.
      const cells = 1 + Math.round((levels[i] ?? 0) * 6)
      bar.style.height = `${cells * 3}px`
    })
    time.textContent = clock(openSince === undefined ? 0 : performance.now() - openSince)
  }

  function tick(): void {
    if (openSince === undefined) return
    levels = [...levels, microphone.level()].slice(-bars)
    drawMeter()
    if (performance.now() - openSince >= maxListenMs) step({ state: { mode: 'off' }, do: 'send' })
  }

  // Back to not listening, as far as anyone can see.
  function rest(): void {
    state = { mode: 'off' }
    clearInterval(timer)
    if (openSince !== undefined) options.onOpen(false)
    openSince = undefined
    options.onChange()
  }

  async function begin(): Promise<void> {
    levels = Array.from({ length: bars }, () => 0)
    drawMeter()
    options.onStart()
    options.onChange()
    try {
      if (!(await microphone.start())) return
    } catch (error) {
      microphone.cancel()
      rest()
      options.onProblem(problemOf(error))
      return
    }
    openSince = performance.now()
    options.onOpen(true)
    timer = setInterval(tick, barEvery)
  }

  async function finish(): Promise<void> {
    const lasted = openSince === undefined ? 0 : performance.now() - openSince
    rest()
    if (lasted < minListenMs) {
      microphone.cancel()
      options.onProblem('short')
      return
    }
    try {
      const samples = await microphone.stop()
      if (isSilent(samples)) options.onProblem('silent')
      else options.onRecording(encodeWav(samples))
    } catch (error) {
      console.error('Could not read the recording:', error)
      options.onProblem('failed')
    }
  }

  function step(next: TalkStep): void {
    state = next.state
    if (next.do === 'start') void begin()
    else if (next.do === 'send') void finish()
  }

  return {
    meter,
    active: () => state.mode !== 'off',
    press: (at = Date.now()) => step(pressTalk(state, at)),
    release: (at = Date.now()) => step(releaseTalk(state, at)),
    cancel() {
      if (state.mode === 'off') return
      microphone.cancel()
      rest()
    },
  }
}
