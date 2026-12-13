// The assistant's only way onto the network: an in-memory session of its own
// (no cookies kept, nothing shared with Kopo's windows or plugins) whose
// request filter cancels anything that is not for the configured origin.
// Redirects are refused, so a server cannot send the key elsewhere.

import { session } from 'electron'
import type { FetchFn } from './stream'

function sameOrigin(url: string, origin: string | undefined): boolean {
  if (!origin) return false
  try {
    return new URL(url).origin === origin
  } catch {
    return false
  }
}

// `origin` is read on every request, so a change in the Hub applies at once.
export function createGuardedFetch(origin: () => string | undefined): FetchFn {
  const ses = session.fromPartition('kopo-assistant')
  ses.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !sameOrigin(details.url, origin()) })
  })
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (event) => event.preventDefault())

  return async (url, init) => {
    if (!sameOrigin(url, origin())) throw new Error('net::ERR_BLOCKED_BY_CLIENT')
    return ses.fetch(url, {
      method: init.method,
      headers: init.headers,
      body: init.body,
      signal: init.signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    })
  }
}
