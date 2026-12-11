import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  contentType,
  isAllowedRequest,
  pluginOrigin,
  resolvePluginRequest,
  runtimePage,
} from './plugin-url'

const id = 'dev.example.timer'
const root = join('C:', 'kopo', 'plugins', 'timer')
const url = (path: string) => `${pluginOrigin(id)}${path}`

describe('resolvePluginRequest', () => {
  it('serves the runtime page at the root', () => {
    expect(resolvePluginRequest(url('/'), id, root)).toEqual({ kind: 'runtime' })
    expect(resolvePluginRequest(url(''), id, root)).toEqual({ kind: 'runtime' })
  })

  it('maps paths to files in the plugin folder', () => {
    expect(resolvePluginRequest(url('/main.js'), id, root)).toEqual({
      kind: 'file',
      path: join(root, 'main.js'),
    })
    expect(resolvePluginRequest(url('/icons/my%20icon.svg?v=2#x'), id, root)).toEqual({
      kind: 'file',
      path: join(root, 'icons', 'my icon.svg'),
    })
  })

  it('refuses other plugins and other schemes', () => {
    for (const other of [
      'kopo-plugin://dev.example.other/main.js',
      'kopo-plugin://dev.example.timer:8080/main.js',
      'kopo-plugin://user@dev.example.timer/main.js',
      'file:///C:/kopo/plugins/timer/main.js',
      'https://dev.example.timer/main.js',
      'not a url',
    ]) {
      expect(resolvePluginRequest(other, id, root), other).toEqual({ kind: 'refused' })
    }
  })

  it('never leaves the plugin folder', () => {
    const attempts = [
      '/..%2fsecret.txt',
      '/..%5csecret.txt',
      '/icons/..%2f..%2fsecret.txt',
      '/%5c%5cserver%5cshare%5cx',
      '/C:%5cWindows%5cwin.ini',
      '/c%3a/secret.txt',
      '/main.js%00.png',
      '/a//b.js',
      '/folder/',
      '/%e0%a4%a',
    ]
    for (const path of attempts) {
      expect(resolvePluginRequest(url(path), id, root), path).toEqual({ kind: 'refused' })
    }
  })

  it('lets the URL parser drop ".." before it gets here', () => {
    // "/../x" and "/%2e%2e/x" are already "/x" once parsed, so they stay inside.
    for (const path of ['/../../secret.txt', '/%2e%2e/secret.txt', '/%2E%2E/%2e%2e/secret.txt']) {
      expect(resolvePluginRequest(url(path), id, root), path).toEqual({
        kind: 'file',
        path: join(root, 'secret.txt'),
      })
    }
  })
})

describe('isAllowedRequest', () => {
  it('allows only the plugin itself and inline data', () => {
    expect(isAllowedRequest(url('/main.js'), id)).toBe(true)
    expect(isAllowedRequest('data:image/png;base64,AAAA', id)).toBe(true)
    expect(isAllowedRequest('blob:kopo-plugin://dev.example.timer/123', id)).toBe(true)
  })

  it('blocks the network, files and other plugins', () => {
    for (const other of [
      'https://example.com/',
      'http://127.0.0.1:8080/',
      'ws://localhost/',
      'wss://example.com/',
      'file:///C:/Windows/win.ini',
      'kopo-plugin://dev.example.other/main.js',
      'chrome://settings',
      'not a url',
    ]) {
      expect(isAllowedRequest(other, id), other).toBe(false)
    }
  })
})

describe('contentType', () => {
  it('knows the usual plugin files', () => {
    expect(contentType('main.js')).toBe('text/javascript; charset=utf-8')
    expect(contentType('panel.HTML')).toBe('text/html; charset=utf-8')
    expect(contentType('icon.svg')).toBe('image/svg+xml')
    expect(contentType('LICENSE')).toBe('application/octet-stream')
  })
})

describe('runtimePage', () => {
  it('loads the main script as a module', () => {
    expect(runtimePage('dist/main.js')).toContain('<script type="module" src="/dist/main.js">')
    expect(runtimePage('./my main.js')).toContain('src="/my%20main.js"')
  })
})
