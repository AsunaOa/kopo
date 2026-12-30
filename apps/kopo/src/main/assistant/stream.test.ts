import { describe, expect, it, vi } from 'vitest'
import type { JsonFile } from '../json-file'
import { createConversationStore, parseConversations } from './conversations'
import { anthropic, openaiCompatible, type ProviderConfig } from './providers'
import { streamReply, testConnection, type FetchFn } from './stream'

const config: ProviderConfig = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'k-12345678',
  model: 'm',
}
const turns = [{ role: 'user' as const, text: 'Hi' }]

// A streamed answer that arrives in the given chunks.
function streamed(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } })
}

function reply(fetch: FetchFn, provider = openaiCompatible, signal = new AbortController().signal) {
  const texts: string[] = []
  const result = streamReply({
    fetch,
    provider,
    config,
    system: 'sys',
    turns,
    signal,
    onText: (text) => texts.push(text),
  })
  return { result, texts }
}

const chunk = (content: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`

describe('streamReply', () => {
  it('passes text on as it comes, across cut chunks', async () => {
    const all = chunk('Bon') + chunk('jour !') + 'data: [DONE]\n\n'
    const fetch = vi.fn<FetchFn>(async () =>
      streamed([all.slice(0, 17), all.slice(17, 50), all.slice(50)]),
    )
    const { result, texts } = reply(fetch)
    expect(await result).toMatchObject({ ok: true, cut: false, calls: [] })
    expect(texts.join('')).toBe('Bonjour !')
    const [url, init] = fetch.mock.calls[0] ?? []
    expect(url).toBe('https://api.example.com/v1/chat/completions')
    expect(init?.method).toBe('POST')
  })

  it('reads Anthropic events', async () => {
    const events = [
      'event: message_start\ndata: {"type":"message_start"}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Coucou"}}\n\n',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ]
    const { result, texts } = reply(async () => streamed(events), anthropic)
    expect(await result).toMatchObject({ ok: true, cut: true })
    expect(texts).toEqual(['Coucou'])
  })

  it('explains HTTP errors', async () => {
    const { result } = reply(
      async () =>
        new Response(JSON.stringify({ error: { message: 'Invalid API key', type: 'auth' } }), {
          status: 401,
        }),
    )
    expect(await result).toEqual({
      ok: false,
      stopped: false,
      error: { kind: 'invalidKey', detail: 'Invalid API key' },
    })
  })

  it('asks again without the effort when the model does not take it', async () => {
    const ask = async (status: number, message: string) => {
      const sent: string[] = []
      const refused = vi.fn()
      const result = await streamReply({
        fetch: async (_url, init) => {
          const body = String(init.body ?? '')
          sent.push(body)
          return body.includes('reasoning_effort')
            ? new Response(JSON.stringify({ error: { message } }), { status })
            : streamed([chunk('Oui'), 'data: [DONE]\n\n'])
        },
        provider: openaiCompatible,
        config: { ...config, effort: 'low' },
        system: 'sys',
        turns,
        signal: new AbortController().signal,
        onText: () => undefined,
        onEffortRefused: refused,
      })
      return { result, requests: sent.length, refused: refused.mock.calls.length }
    }
    expect(await ask(400, 'Unknown parameter for this model: reasoning_effort')).toMatchObject({
      result: { ok: true, text: 'Oui' },
      requests: 2,
      refused: 1,
    })
    expect(await ask(422, 'Bad input')).toMatchObject({ result: { ok: true }, requests: 2 })
    // A bad key or an empty quota is not about the effort.
    expect(await ask(400, 'API key not valid')).toMatchObject({
      result: { ok: false, error: { kind: 'invalidKey' } },
      requests: 1,
      refused: 0,
    })
    expect(await ask(429, 'Quota exceeded')).toMatchObject({ requests: 1 })
  })

  it('reports an error sent in the middle of the stream', async () => {
    const { result, texts } = reply(async () =>
      streamed([chunk('Hel'), 'data: {"error":{"message":"quota exceeded"}}\n\n']),
    )
    expect(await result).toMatchObject({ ok: false, error: { kind: 'quota' } })
    expect(texts).toEqual(['Hel'])
  })

  it('reports a missing network', async () => {
    const { result } = reply(async () => {
      throw new TypeError('net::ERR_NAME_NOT_RESOLVED')
    })
    expect(await result).toMatchObject({ ok: false, error: { kind: 'network' } })
  })

  it('treats an empty stream as an error', async () => {
    const { result } = reply(async () => streamed(['data: [DONE]\n\n']))
    expect(await result).toMatchObject({ ok: false, error: { kind: 'unknown' } })
  })

  it('stops when the user stops it', async () => {
    const controller = new AbortController()
    const fetch: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    const { result } = reply(fetch, openaiCompatible, controller.signal)
    controller.abort()
    expect(await result).toEqual({ ok: false, stopped: true })
  })

  it('gives up on a silent stream', async () => {
    const fetch: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    const result = await streamReply({
      fetch,
      provider: openaiCompatible,
      config,
      system: '',
      turns,
      signal: new AbortController().signal,
      onText: () => {},
      idleMs: 10,
    })
    expect(result).toMatchObject({ ok: false, stopped: false, error: { kind: 'network' } })
  })
})

describe('testConnection', () => {
  it('lists models and says whether the chosen one is there', async () => {
    const fetch = vi.fn<FetchFn>(async () => Response.json({ data: [{ id: 'm' }, { id: 'n' }] }))
    expect(await testConnection(fetch, openaiCompatible, config)).toEqual({
      ok: true,
      modelFound: true,
    })
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.example.com/v1/models')
    expect(fetch.mock.calls[0]?.[1].method).toBe('GET')
    expect(
      await testConnection(
        async () => Response.json({ data: [{ id: 'x' }] }),
        openaiCompatible,
        config,
      ),
    ).toEqual({ ok: true, modelFound: false })
  })

  it('reports a refused key', async () => {
    const result = await testConnection(
      async () => new Response('{"error":{"message":"bad key"}}', { status: 401 }),
      anthropic,
      config,
    )
    expect(result).toEqual({ ok: false, error: { kind: 'invalidKey', detail: 'bad key' } })
  })

  it('accepts a server without a models list', async () => {
    const result = await testConnection(
      async () => new Response('Not Found', { status: 404 }),
      openaiCompatible,
      config,
    )
    expect(result).toEqual({ ok: true, modelFound: null })
  })
})

function memoryFile(initial?: unknown): JsonFile & { value: unknown } {
  const file = {
    value: initial,
    read: async () => file.value,
    write: async (value: unknown) => {
      file.value = JSON.parse(JSON.stringify(value))
    },
  }
  return file
}

describe('conversations', () => {
  it('keeps messages in the current conversation and starts new ones', async () => {
    const file = memoryFile()
    let n = 0
    const store = createConversationStore(
      file,
      () => 1000,
      () => `c${++n}`,
    )
    expect(await store.current()).toEqual([])
    await store.append({ role: 'user', text: 'Hi', at: 1 })
    await store.append({ role: 'kopo', text: 'Hello', at: 2, cut: true })
    expect(await store.current()).toHaveLength(2)
    await store.startNew()
    expect(await store.current()).toEqual([])
    expect(await store.count()).toBe(1)
    await store.append({ role: 'user', text: 'Again', at: 3 })
    expect(await store.count()).toBe(2)
    expect(parseConversations(file.value).map((c) => c.id)).toEqual(['c1', 'c2'])
    await store.clear()
    expect(await store.count()).toBe(0)
    expect(file.value).toEqual({ schemaVersion: 1, conversations: [] })
  })

  it('deletes the current conversation only', async () => {
    const file = memoryFile()
    let n = 0
    const store = createConversationStore(
      file,
      () => 1000,
      () => `c${++n}`,
    )
    await store.append({ role: 'user', text: 'Keep me', at: 1 })
    await store.startNew()
    await store.append({ role: 'user', text: 'Delete me', at: 2 })
    await store.deleteCurrent()
    // The one before does not come back as current.
    expect(await store.current()).toEqual([])
    expect(parseConversations(file.value).map((c) => c.id)).toEqual(['c1'])
    // A conversation not written to yet: nothing else goes.
    await store.deleteCurrent()
    expect(parseConversations(file.value).map((c) => c.id)).toEqual(['c1'])
    await store.append({ role: 'user', text: 'New', at: 3 })
    expect(parseConversations(file.value).map((c) => c.id)).toEqual(['c1', 'c3'])
  })

  it('reads a file and drops what is wrong', () => {
    expect(
      parseConversations({
        schemaVersion: 1,
        conversations: [
          {
            id: 'a',
            startedAt: 1,
            messages: [
              { role: 'user', text: 'ok', at: 1 },
              { role: 'system', text: 'x', at: 1 },
              7,
            ],
          },
          { id: 2 },
        ],
      }),
    ).toEqual([{ id: 'a', startedAt: 1, messages: [{ role: 'user', text: 'ok', at: 1 }] }])
    expect(parseConversations(undefined)).toEqual([])
  })
})
