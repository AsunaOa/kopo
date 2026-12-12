import { describe, expect, it } from 'vitest'
import { ApiError } from './errors'
import { createNetProxy, fetchChecked, parseFetchInit, type FetchFn } from './net'

const granted = new Set(['network:api.example.com'])

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof ApiError ? error.code : `other: ${String(error)}`
  }
}

// Answers from a table of URL -> response, and records each request.
function fakeFetch(routes: Record<string, () => Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fetch: FetchFn = (url, init) => {
    calls.push({ url, init })
    const route = routes[url]
    return Promise.resolve(route ? route() : new Response('missing', { status: 404 }))
  }
  return { fetch, calls }
}

describe('parseFetchInit', () => {
  it('reads method, headers and body', () => {
    expect(parseFetchInit(undefined)).toEqual({ method: 'GET', headers: {} })
    expect(parseFetchInit({ method: 'post', headers: { 'x-a': '1' }, body: '{}' })).toEqual({
      method: 'POST',
      headers: { 'x-a': '1' },
      body: '{}',
    })
  })

  it('refuses the rest', () => {
    expect(() => parseFetchInit({ credentials: 'include' })).toThrow('not supported')
    expect(() => parseFetchInit({ method: 'TRACE' })).toThrow('init.method')
    expect(() => parseFetchInit({ headers: { a: 1 } })).toThrow('must be a string')
    expect(() => parseFetchInit({ body: 'x' })).toThrow('cannot have a body')
    expect(() => parseFetchInit('GET')).toThrow('must be an object')
  })
})

describe('fetchChecked', () => {
  it('needs the permission for the host, port included', async () => {
    const { fetch, calls } = fakeFetch({ 'https://api.example.com/a': () => new Response('ok') })
    const get = { method: 'GET', headers: {} }
    for (const url of [
      'https://other.example.com/',
      'https://api.example.com:8443/',
      'file:///c:/x',
    ]) {
      expect(await code(fetchChecked(fetch, url, get, granted)), url).not.toBe('ok')
    }
    expect(calls).toEqual([])
    const response = await fetchChecked(fetch, 'https://api.example.com/a', get, granted)
    expect(await response.text()).toBe('ok')
  })

  it('passes method, headers and body on', async () => {
    const { fetch, calls } = fakeFetch({ 'https://api.example.com/a': () => new Response('ok') })
    await fetchChecked(
      fetch,
      'https://api.example.com/a',
      { method: 'POST', headers: { 'x-a': '1' }, body: '{}' },
      granted,
    )
    expect(calls[0]?.init).toEqual({ method: 'POST', headers: { 'x-a': '1' }, body: '{}' })
  })
})

describe('createNetProxy', () => {
  const timers = {
    setTimeout: (() => 0) as unknown as typeof setTimeout,
    clearTimeout: () => undefined,
  }

  function proxy(routes: Record<string, () => Response>) {
    const fake = fakeFetch(routes)
    const seen: string[] = []
    const net = createNetProxy((pluginId, grants) => {
      seen.push(`${pluginId} ${[...grants].join()}`)
      return fake.fetch
    }, timers)
    return { net, seen }
  }

  it('returns the head, then the body once', async () => {
    const { net, seen } = proxy({
      'https://api.example.com/x': () =>
        new Response('{"a":1}', { status: 201, headers: { 'content-type': 'application/json' } }),
    })
    const head = await net.fetch(7, 'dev.example.chat', granted, 'https://api.example.com/x', {})
    expect(head).toMatchObject({
      ok: true,
      status: 201,
      headers: { 'content-type': 'application/json' },
    })
    expect(seen).toEqual(['dev.example.chat network:api.example.com'])
    expect(await net.body(7, head.id)).toBe('{"a":1}')
    expect(await code(net.body(7, head.id))).toBe('invalid')
  })

  it('streams the body in chunks', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: one\n'))
        controller.enqueue(new TextEncoder().encode('data: two\n'))
        controller.close()
      },
    })
    const { net } = proxy({ 'https://api.example.com/s': () => new Response(stream) })
    const head = await net.fetch(1, 'dev.a', granted, 'https://api.example.com/s', undefined)
    const chunks: string[] = []
    expect(await net.body(1, head.id, (chunk) => chunks.push(chunk))).toBeUndefined()
    expect(chunks.join('')).toBe('data: one\ndata: two\n')
  })

  it('keeps a response for the page that asked', async () => {
    const { net } = proxy({ 'https://api.example.com/x': () => new Response('mine') })
    const head = await net.fetch(1, 'dev.a', granted, 'https://api.example.com/x', undefined)
    expect(await code(net.body(2, head.id))).toBe('invalid')
    net.forget(1)
    expect(await code(net.body(1, head.id))).toBe('invalid')
  })
})
