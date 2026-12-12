// kopo.net.fetch, made by the core on the plugin's behalf. The first URL is
// checked here against the plugin's "network:<host>" permissions; the fetch
// function must check every redirect too (the Electron one does it in the
// plugin's network session, see session-fetch.ts). The body stays in the
// core until the plugin reads it, whole or in chunks.

import type { ResponseHead } from '../../../shared/plugin-calls'
import { requiredPermission } from '../broker'
import { optionalObject, optionalText } from './args'
import { ApiError, invalid } from './errors'

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>

export interface FetchRequest {
  method: string
  headers: Record<string, string>
  body?: string
}

const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']

export const netLimits = {
  requestBody: 10_000_000,
  // A body read whole with text() or json(). Streams have no limit.
  responseText: 20_000_000,
  // An unread response is dropped after this long.
  unreadMs: 60_000,
} as const

export function parseFetchInit(value: unknown): FetchRequest {
  const init = optionalObject(value, 'init') ?? {}
  for (const name of Object.keys(init)) {
    if (!['method', 'headers', 'body'].includes(name)) {
      throw invalid(`init.${name} is not supported.`)
    }
  }
  const method = (optionalText(init.method, 'init.method', 10) ?? 'GET').toUpperCase()
  if (!methods.includes(method)) throw invalid(`init.method must be one of ${methods.join(', ')}.`)
  const headers: Record<string, string> = {}
  const rawHeaders = optionalObject(init.headers, 'init.headers') ?? {}
  if (Object.keys(rawHeaders).length > 100) throw invalid('Too many headers.')
  for (const [name, headerValue] of Object.entries(rawHeaders)) {
    if (typeof headerValue !== 'string') throw invalid(`The header ${name} must be a string.`)
    headers[name] = headerValue
  }
  const body = optionalText(init.body, 'init.body', netLimits.requestBody)
  if (body !== undefined && (method === 'GET' || method === 'HEAD')) {
    throw invalid(`A ${method} request cannot have a body.`)
  }
  return body === undefined ? { method, headers } : { method, headers, body }
}

export function checkUrl(url: unknown, granted: ReadonlySet<string>): string {
  const requirement = requiredPermission('net.fetch', [url])
  if (!requirement.ok) throw new ApiError(requirement.error.code, requirement.error.message)
  const { permission } = requirement
  if (permission !== null && !granted.has(permission)) {
    throw new ApiError(
      'permission',
      `Fetching ${String(url)} needs the "${permission}" permission.`,
    )
  }
  return url as string
}

export async function fetchChecked(
  fetch: FetchFn,
  url: unknown,
  request: FetchRequest,
  granted: ReadonlySet<string>,
): Promise<Response> {
  const checked = checkUrl(url, granted)
  return fetch(checked, { method: request.method, headers: request.headers, body: request.body })
}

export interface NetProxy {
  // `owner` is the page asking; `pluginId` picks the plugin's own session.
  fetch(
    owner: number,
    pluginId: string,
    granted: ReadonlySet<string>,
    url: unknown,
    init: unknown,
  ): Promise<ResponseHead>
  // Reads a body: whole (`onChunk` undefined) or chunk by chunk.
  body(owner: number, id: unknown, onChunk?: (chunk: string) => void): Promise<string | undefined>
  // Drops the responses a page did not read (the page is gone).
  forget(owner: number): void
}

export function createNetProxy(
  // The plugin's fetch, which follows redirects only to hosts in `granted`.
  fetchFor: (pluginId: string, granted: ReadonlySet<string>) => FetchFn,
  timers: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout } = globalThis,
): NetProxy {
  let next = 0
  const pending = new Map<
    string,
    { owner: number; response: Response; timer: ReturnType<typeof setTimeout> }
  >()

  function drop(id: string): void {
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    timers.clearTimeout(entry.timer)
    entry.response.body?.cancel().catch(() => undefined)
  }

  return {
    async fetch(owner, pluginId, granted, url, init) {
      const request = parseFetchInit(init)
      const response = await fetchChecked(fetchFor(pluginId, granted), url, request, granted)
      const id = `${owner}:${++next}`
      const timer = timers.setTimeout(() => drop(id), netLimits.unreadMs)
      pending.set(id, { owner, response, timer })
      return {
        id,
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        url: response.url || String(url),
        headers: Object.fromEntries(response.headers),
      }
    },

    async body(owner, id, onChunk) {
      const entry = typeof id === 'string' ? pending.get(id) : undefined
      // Another page's response is as unknown as a made-up one.
      if (!entry || entry.owner !== owner) {
        throw invalid('This response is unknown or was already read.')
      }
      pending.delete(id as string)
      timers.clearTimeout(entry.timer)
      const reader = entry.response.body?.getReader()
      if (!reader) return onChunk ? undefined : ''
      const decoder = new TextDecoder()
      let whole = ''
      for (;;) {
        const { done, value } = await reader.read()
        const chunk = decoder.decode(value, { stream: !done })
        if (onChunk) {
          if (chunk) onChunk(chunk)
        } else {
          whole += chunk
          if (whole.length > netLimits.responseText) {
            await reader.cancel()
            throw new ApiError('failed', 'The response is too large to read whole. Use stream().')
          }
        }
        if (done) break
      }
      return onChunk ? undefined : whole
    },

    forget(owner) {
      for (const [id, entry] of pending) if (entry.owner === owner) drop(id)
    },
  }
}
