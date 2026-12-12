import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installPlugin, isInside, removePluginFolder } from './install'

let base: string
let pluginsDir: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'kopo-install-'))
  pluginsDir = join(base, 'userData', 'plugins')
  await mkdir(pluginsDir, { recursive: true })
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

const manifest = (id: string) => ({
  id,
  name: 'Example',
  version: '1.0.0',
  kopoApi: '^1',
  main: 'main.js',
  contributes: {
    actions: [{ id: 'go', title: 'Go', icon: 'icons/go.svg', kind: 'instant' }],
  },
})

async function makePlugin(name: string, id = 'dev.example.go'): Promise<string> {
  const dir = join(base, name)
  await mkdir(join(dir, 'icons'), { recursive: true })
  await writeFile(join(dir, 'kopo-plugin.json'), JSON.stringify(manifest(id)))
  await writeFile(join(dir, 'main.js'), '// main')
  await writeFile(join(dir, 'icons', 'go.svg'), '<svg/>')
  return dir
}

const free = () => false

describe('installPlugin', () => {
  it('copies a valid plugin into plugins/<id>', async () => {
    const source = await makePlugin('source')
    const result = await installPlugin(source, pluginsDir, free)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.plugin.manifest.id).toBe('dev.example.go')
    expect(result.plugin.builtIn).toBe(false)
    expect(result.plugin.dir).toBe(join(pluginsDir, 'dev.example.go'))
    expect(await readFile(join(pluginsDir, 'dev.example.go', 'icons', 'go.svg'), 'utf8')).toBe(
      '<svg/>',
    )
    // No temporary folder left behind.
    expect(await readdir(pluginsDir)).toEqual(['dev.example.go'])
  })

  it('refuses a folder that is not a valid plugin', async () => {
    const empty = join(base, 'empty')
    await mkdir(empty)
    expect(await installPlugin(empty, pluginsDir, free)).toEqual({
      ok: false,
      reason: 'problem',
      problem: { kind: 'noManifest' },
    })
    const builtInId = await makePlugin('reserved', 'kopo.fake')
    const reserved = await installPlugin(builtInId, pluginsDir, free)
    expect(reserved.ok === false && reserved.reason).toBe('problem')
    expect(await readdir(pluginsDir)).toEqual([])
  })

  it('refuses an id that is taken or a folder already there', async () => {
    const source = await makePlugin('source')
    expect(await installPlugin(source, pluginsDir, (id) => id === 'dev.example.go')).toEqual({
      ok: false,
      reason: 'exists',
      id: 'dev.example.go',
    })
    await mkdir(join(pluginsDir, 'dev.example.go'))
    expect((await installPlugin(source, pluginsDir, free)).ok).toBe(false)
    const inside = join(pluginsDir, 'dev.example.go')
    expect(await installPlugin(inside, pluginsDir, free)).toEqual({
      ok: false,
      reason: 'alreadyHere',
    })
  })

  it('does not copy links, and fails when the manifest needed one', async () => {
    const outside = join(base, 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'secret.txt'), 'SECRET')
    const source = await makePlugin('source')
    // A junction needs no special rights on Windows.
    await symlink(outside, join(source, 'linked'), 'junction')
    const result = await installPlugin(source, pluginsDir, free)
    expect(result.ok).toBe(true)
    expect(await readdir(join(pluginsDir, 'dev.example.go'))).not.toContain('linked')

    const needsLink = await makePlugin('needs-link', 'dev.example.link')
    await rm(join(needsLink, 'icons'), { recursive: true })
    await symlink(join(base, 'source', 'icons'), join(needsLink, 'icons'), 'junction')
    expect(await installPlugin(needsLink, pluginsDir, free)).toEqual({
      ok: false,
      reason: 'problem',
      problem: { kind: 'missingFile', path: 'icons/go.svg' },
    })
    expect(await readdir(pluginsDir)).toEqual(['dev.example.go'])
  })

  it('refuses a folder over the limits', async () => {
    const source = await makePlugin('source')
    expect(await installPlugin(source, pluginsDir, free, { files: 2, bytes: 1000 })).toEqual({
      ok: false,
      reason: 'tooBig',
    })
    expect(await installPlugin(source, pluginsDir, free, { files: 100, bytes: 10 })).toEqual({
      ok: false,
      reason: 'tooBig',
    })
  })
})

describe('removePluginFolder', () => {
  it('deletes a folder inside the plugins folder only', async () => {
    const dir = join(pluginsDir, 'dev.example.go')
    await mkdir(dir)
    await removePluginFolder(pluginsDir, dir)
    expect(await readdir(pluginsDir)).toEqual([])
    await expect(removePluginFolder(pluginsDir, base)).rejects.toThrow()
    await expect(removePluginFolder(pluginsDir, pluginsDir)).rejects.toThrow()
    await expect(removePluginFolder(pluginsDir, join(pluginsDir, '..', 'x'))).rejects.toThrow()
  })

  it('tells what is inside', () => {
    expect(isInside('/a/b', '/a/b/c')).toBe(true)
    expect(isInside('/a/b', '/a/b')).toBe(false)
    expect(isInside('/a/b', '/a/bc')).toBe(false)
  })
})
