import { describe, expect, it } from 'vitest'
import { pluginMethods } from '../../shared/plugin-calls'
import { authorize, requiredPermission } from './broker'

describe('requiredPermission', () => {
  it('maps calls to the permission they need', () => {
    expect(requiredPermission('notifications.show', ['Hi'])).toEqual({
      ok: true,
      permission: 'notifications',
    })
    expect(requiredPermission('clipboard.readText', [])).toEqual({
      ok: true,
      permission: 'clipboard.read',
    })
    expect(requiredPermission('clipboard.watch', [])).toEqual({
      ok: true,
      permission: 'clipboard.read',
    })
    expect(requiredPermission('clipboard.writeText', ['x'])).toEqual({
      ok: true,
      permission: 'clipboard.write',
    })
  })

  it('needs nothing for calls that only touch the plugin itself or Kopo', () => {
    const free = pluginMethods.filter(
      (method) =>
        ![
          'notifications.show',
          'clipboard.readText',
          'clipboard.watch',
          'clipboard.writeText',
          'net.fetch',
        ].includes(method),
    )
    for (const method of free) {
      expect(requiredPermission(method, []), method).toEqual({ ok: true, permission: null })
    }
  })

  it('takes the network permission from the URL host, as URL.host writes it', () => {
    expect(requiredPermission('net.fetch', ['https://api.example.com/v1/chat'])).toEqual({
      ok: true,
      permission: 'network:api.example.com',
    })
    expect(requiredPermission('net.fetch', ['https://API.Example.com:443/x'])).toEqual({
      ok: true,
      permission: 'network:api.example.com',
    })
    expect(requiredPermission('net.fetch', ['http://localhost:11434/api'])).toEqual({
      ok: true,
      permission: 'network:localhost:11434',
    })
  })

  it('refuses URLs it cannot check', () => {
    for (const url of [
      42,
      'not a url',
      'file:///c:/secret.txt',
      'kopo-plugin://other/x',
      'ws://a.b/',
    ]) {
      const requirement = requiredPermission('net.fetch', [url])
      expect(requirement.ok, String(url)).toBe(false)
      expect(!requirement.ok && requirement.error.code).toBe('invalid')
    }
  })
})

describe('authorize', () => {
  it('lets calls through when the permission is held', () => {
    expect(authorize('notifications.show', ['Hi'], new Set(['notifications']))).toEqual({
      ok: true,
    })
    expect(authorize('storage.get', ['k'], new Set())).toEqual({ ok: true })
    expect(
      authorize('net.fetch', ['https://api.example.com/'], new Set(['network:api.example.com'])),
    ).toEqual({ ok: true })
  })

  it('refuses calls without the permission and names it', () => {
    const decision = authorize('clipboard.readText', [], new Set(['clipboard.write']))
    expect(decision).toEqual({
      ok: false,
      error: {
        code: 'permission',
        message: 'This call needs the "clipboard.read" permission, which the plugin does not hold.',
      },
    })
  })

  it('matches network hosts exactly, port included', () => {
    const granted = new Set(['network:api.example.com'])
    expect(authorize('net.fetch', ['https://evil.example.com/'], granted).ok).toBe(false)
    expect(authorize('net.fetch', ['https://api.example.com.evil.net/'], granted).ok).toBe(false)
    expect(authorize('net.fetch', ['https://api.example.com:8443/'], granted).ok).toBe(false)
    expect(authorize('net.fetch', ['http://api.example.com/'], granted).ok).toBe(true)
  })
})
