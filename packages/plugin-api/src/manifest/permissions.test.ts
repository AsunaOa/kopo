import { describe, expect, it } from 'vitest'
import { checkPermission, isValidHost } from './permissions'

describe('checkPermission', () => {
  it('accepts the known permissions', () => {
    for (const permission of ['notifications', 'clipboard.read', 'clipboard.write']) {
      expect(checkPermission(permission), permission).toBeNull()
    }
    expect(checkPermission('network:api.example.com')).toBeNull()
  })

  it('refuses reserved permissions as not available yet', () => {
    for (const permission of ['fs', 'media.nowPlaying', 'system.wallpaper', 'audio.play']) {
      expect(checkPermission(permission), permission).toBe('permission.notAvailable')
    }
  })

  it('refuses unknown permissions', () => {
    for (const permission of [
      '',
      'network',
      'Notifications',
      'clipboard',
      'camera',
      'clipboard.*',
    ]) {
      expect(checkPermission(permission), permission).toBe('permission.unknown')
    }
  })

  it('refuses network permissions with a bad host', () => {
    expect(checkPermission('network:')).toBe('permission.host')
    expect(checkPermission('network:https://api.example.com')).toBe('permission.host')
  })
})

describe('isValidHost', () => {
  it('accepts host names, IPv4 addresses and ports', () => {
    const good = [
      'localhost',
      'example.com',
      'api.example.com',
      'my-host.example.co.uk',
      'localhost:11434',
      'api.example.com:443',
      '127.0.0.1',
      '192.168.1.20:8080',
      'xn--bcher-kva.example',
      '1password.com',
    ]
    for (const host of good) expect(isValidHost(host), host).toBe(true)
  })

  it('refuses everything else', () => {
    const bad = [
      '',
      'API.example.com',
      'https://example.com',
      'example.com/path',
      '*.example.com',
      'example..com',
      '.example.com',
      'example.com.',
      '-example.com',
      'example-.com',
      'exa_mple.com',
      'example.com:',
      'example.com:0',
      'example.com:080',
      'example.com:65536',
      'example.com:1:2',
      '256.1.1.1',
      '1.2.3',
      '01.2.3.4',
      '[::1]',
      'user@example.com',
      'a'.repeat(64) + '.com',
    ]
    for (const host of bad) expect(isValidHost(host), host).toBe(false)
  })
})
