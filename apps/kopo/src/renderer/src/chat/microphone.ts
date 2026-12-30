// The microphone, open only between `start` and `stop` or `cancel`. The
// recording stays in memory, and comes out as plain samples.

import { levelOf, listenRate } from '../../../shared/assistant/listen'

export interface Microphone {
  // True once sound is coming in; false when it was cancelled before.
  start(): Promise<boolean>
  // Closes the microphone and gives what it heard, at `listenRate`.
  stop(): Promise<Float32Array>
  cancel(): void
  // How loud it is right now, 0 to 1.
  level(): number
}

interface Take {
  stream: MediaStream
  recorder: MediaRecorder
  chunks: Blob[]
  context: AudioContext
  analyser: AnalyserNode
}

// Lets the microphone go: Windows takes its icon away.
function release(take: Take): void {
  for (const track of take.stream.getTracks()) track.stop()
  void take.context.close()
}

export function createMicrophone(): Microphone {
  let take: Take | undefined
  // Goes up with each start and cancel, so a late answer is dropped.
  let turn = 0

  return {
    async start() {
      const mine = ++turn
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      if (mine !== turn) {
        for (const track of stream.getTracks()) track.stop()
        return false
      }
      const context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      context.createMediaStreamSource(stream).connect(analyser)
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 })
      const current: Take = { stream, recorder, chunks: [], context, analyser }
      take = current
      recorder.ondataavailable = (event) => current.chunks.push(event.data)
      await new Promise<void>((resolve, reject) => {
        recorder.onstart = () => resolve()
        recorder.onerror = () => reject(new Error('The recorder failed'))
        recorder.start()
      })
      return mine === turn
    },

    async stop() {
      const current = take
      take = undefined
      turn++
      if (!current) return new Float32Array(0)
      const { recorder, chunks } = current
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve()
        if (recorder.state === 'inactive') resolve()
        else recorder.stop()
      })
      release(current)
      const bytes = await new Blob(chunks).arrayBuffer()
      // Decoding also brings it to the rate asked for.
      const decoder = new OfflineAudioContext(1, 1, listenRate)
      return mono(await decoder.decodeAudioData(bytes))
    },

    cancel() {
      turn++
      const current = take
      take = undefined
      if (!current) return
      if (current.recorder.state !== 'inactive') current.recorder.stop()
      release(current)
    },

    level() {
      if (!take) return 0
      const samples = new Float32Array(take.analyser.fftSize)
      take.analyser.getFloatTimeDomainData(samples)
      return levelOf(samples)
    },
  }
}

function mono(buffer: AudioBuffer): Float32Array {
  const samples = buffer.getChannelData(0).slice()
  for (let channel = 1; channel < buffer.numberOfChannels; channel++) {
    buffer.getChannelData(channel).forEach((sample, i) => (samples[i] = (samples[i] ?? 0) + sample))
  }
  return samples.map((sample) => sample / buffer.numberOfChannels)
}
