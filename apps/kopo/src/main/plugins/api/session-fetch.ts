// The fetch behind kopo.net.fetch. Each plugin gets its own in-memory session
// (nothing shared with Kopo or other plugins, nothing kept on disk), and that
// session cancels any request, redirects included, to a host the plugin does
// not hold "network:<host>" for.

import { session } from 'electron'
import { requiredPermission } from '../broker'
import { ApiError } from './errors'
import type { FetchFn } from './net'

const grants = new Map<string, ReadonlySet<string>>()
// The last request the session cancelled, to explain the error.
const cancelled = new Map<string, string>()
const guarded = new Set<string>()

function allowed(pluginId: string, url: string): boolean {
  const requirement = requiredPermission('net.fetch', [url])
  if (!requirement.ok) return false
  const { permission } = requirement
  return permission === null || grants.get(pluginId)?.has(permission) === true
}

export function sessionFetch(pluginId: string, granted: ReadonlySet<string>): FetchFn {
  grants.set(pluginId, granted)
  const ses = session.fromPartition(`kopo-plugin-net-${pluginId}`)
  if (!guarded.has(pluginId)) {
    guarded.add(pluginId)
    ses.webRequest.onBeforeRequest((details, callback) => {
      const ok = allowed(pluginId, details.url)
      if (!ok) cancelled.set(pluginId, details.url)
      callback({ cancel: !ok })
    })
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  }
  return async (url, init) => {
    cancelled.delete(pluginId)
    try {
      return await ses.fetch(url, { ...init, redirect: 'follow' })
    } catch (error) {
      const target = cancelled.get(pluginId)
      if (target) {
        throw new ApiError(
          'permission',
          `The request was sent on to ${target}, which needs a permission the plugin does not hold.`,
        )
      }
      throw error
    }
  }
}
