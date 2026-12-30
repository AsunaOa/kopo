import { describe, expect, it, vi } from 'vitest'
import { encodeWav } from '../../shared/assistant/listen'
import type { ProviderConfig } from './providers'
import type { FetchFn } from './stream'
import { transcribe, transcriptionRequest, transcriptionText } from './transcribe'

const config: ProviderConfig = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'k-12345678',
  model: 'listen-1',
}
const audio = encodeWav(Float32Array.from([0, 0.5, -0.5]))

describe('transcriptionRequest', () => {
  it('sends the recording as a file with the model', () => {
    const request = transcriptionRequest('file', config, audio, 'xyz')
    expect(request).toMatchObject({
      url: 'https://api.example.com/v1/audio/transcriptions',
      method: 'POST',
      headers: {
        authorization: 'Bearer k-12345678',
        'content-type': 'multipart/form-data; boundary=xyz',
      },
    })
    const bytes = Buffer.from(request.body as Uint8Array)
    const text = bytes.toString('latin1')
    expect(
      text.startsWith('--xyz\r\nContent-Disposition: form-data; name="model"\r\n\r\nlisten-1'),
    ).toBe(true)
    expect(text).toContain('name="file"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n')
    expect(text.endsWith('\r\n--xyz--\r\n')).toBe(true)
    expect(bytes.includes(Buffer.from(audio))).toBe(true)
  })

  it('is read back whole by a standard form parser', async () => {
    const request = transcriptionRequest('file', config, audio)
    const form = await new Response(request.body as Uint8Array<ArrayBuffer>, {
      headers: request.headers,
    }).formData()
    expect(form.get('model')).toBe('listen-1')
    const file = form.get('file') as File
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio)
  })

  it('puts the recording in a chat message where there is no such address', () => {
    const request = transcriptionRequest('chat', { ...config, effort: 'low' }, audio)
    expect(request.url).toBe('https://api.example.com/v1/chat/completions')
    const body = JSON.parse(request.body as string)
    expect(body).toMatchObject({ model: 'listen-1', reasoning_effort: 'low' })
    expect(body.messages[0].content[1]).toEqual({
      type: 'input_audio',
      input_audio: { data: Buffer.from(audio).toString('base64'), format: 'wav' },
    })
  })
})

describe('transcriptionText', () => {
  it('reads both kinds of answer', () => {
    expect(transcriptionText('file', { text: ' Coucou Kopo ' })).toBe('Coucou Kopo')
    expect(transcriptionText('file', {})).toBeUndefined()
    expect(transcriptionText('chat', { choices: [{ message: { content: 'Coucou\n' } }] })).toBe(
      'Coucou',
    )
    expect(transcriptionText('chat', { choices: [{ message: {} }] })).toBe('')
    expect(transcriptionText('chat', { choices: [] })).toBeUndefined()
    expect(transcriptionText('chat', null)).toBeUndefined()
  })
})

describe('transcribe', () => {
  const run = (fetch: FetchFn, signal = new AbortController().signal, timeoutMs?: number) =>
    transcribe({ fetch, kind: 'file', config, audio, signal, timeoutMs })
  const hang: FetchFn = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    })

  it('returns the words', async () => {
    const fetch = vi.fn<FetchFn>(async () => new Response('{"text":"Coucou"}'))
    expect(await run(fetch)).toEqual({ ok: true, text: 'Coucou' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('explains what went wrong', async () => {
    const refused = new Response('{"error":{"message":"Invalid API key"}}', { status: 401 })
    expect(await run(async () => refused)).toMatchObject({ error: { kind: 'invalidKey' } })
    expect(await run(async () => new Response('<html>'))).toMatchObject({
      error: { kind: 'unknown' },
    })
    const offline = async () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED'))
    expect(await run(offline)).toMatchObject({ error: { kind: 'network' } })
    expect(await run(hang, undefined, 5)).toMatchObject({
      error: { kind: 'network', detail: 'timeout' },
    })
  })

  it('names the model that listens when the server does not know it', async () => {
    const missing = async () => new Response('404 page not found', { status: 404 })
    expect(await run(missing)).toMatchObject({
      error: { kind: 'listenModel', model: 'listen-1' },
    })
    const refused = async () => new Response('', { status: 405 })
    expect(await run(refused)).toMatchObject({ error: { kind: 'listenModel' } })
  })

  it('asks again without the effort setting when it is refused', async () => {
    const bodies: string[] = []
    const fetch: FetchFn = async (_url, init) => {
      bodies.push(String(init.body))
      return bodies.length === 1
        ? new Response('{"error":{"message":"Unsupported value"}}', { status: 400 })
        : new Response('{"choices":[{"message":{"content":"Coucou"}}]}')
    }
    const result = await transcribe({
      fetch,
      kind: 'chat',
      config: { ...config, effort: 'low' },
      audio,
      signal: new AbortController().signal,
    })
    expect(result).toEqual({ ok: true, text: 'Coucou' })
    expect(bodies.map((body) => body.includes('reasoning_effort'))).toEqual([true, false])
  })

  it('stops when the user stops it', async () => {
    const controller = new AbortController()
    const result = run(hang, controller.signal)
    controller.abort()
    expect(await result).toEqual({ ok: false, stopped: true })
  })
})
