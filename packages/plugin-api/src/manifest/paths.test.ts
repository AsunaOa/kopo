import { describe, expect, it } from 'vitest'
import { checkRelativePath } from './paths'

describe('checkRelativePath', () => {
  it('accepts paths inside the folder', () => {
    for (const path of ['main.js', 'dist/main.js', './icon.svg', 'a/./b.html', 'my icon.png']) {
      expect(checkRelativePath(path), path).toBeNull()
    }
  })

  it('refuses absolute paths', () => {
    for (const path of [
      '/main.js',
      '\\main.js',
      'C:\\main.js',
      'c:/main.js',
      'C:main.js',
      '//server/x.js',
    ]) {
      expect(checkRelativePath(path), path).toBe('path.absolute')
    }
  })

  it('refuses URLs', () => {
    for (const path of [
      'https://example.com/main.js',
      'file:///c/main.js',
      'kopo-plugin://x/a.js',
      'data:text/html,x',
    ]) {
      expect(checkRelativePath(path), path).toBe('path.url')
    }
  })

  it('refuses going up', () => {
    for (const path of ['../main.js', 'a/../../main.js', 'a/..', '..']) {
      expect(checkRelativePath(path), path).toBe('path.parent')
    }
  })

  it('refuses other ways out and odd forms', () => {
    const bad = [
      'a\\..\\..\\main.js',
      '%2e%2e/main.js',
      'main.js?x=1',
      'main.js#top',
      'dir/a:b.js',
      'a//b.js',
      'dir/',
      'a\u0000.js',
    ]
    for (const path of bad) expect(checkRelativePath(path), path).toBe('path.invalid')
  })
})
