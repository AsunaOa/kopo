import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { describeProblem, discoverPlugins, manifestFile } from './discovery'

let base: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'kopo-discovery-'))
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

function manifest(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, name: id, version: '1.0.0', kopoApi: '^1', main: 'main.js', ...extra }
}

async function plugin(
  folder: string,
  content: Record<string, unknown> | string | null,
  files: string[] = ['main.js'],
): Promise<string> {
  const dir = join(base, folder)
  await mkdir(dir, { recursive: true })
  if (content !== null) {
    const text = typeof content === 'string' ? content : JSON.stringify(content)
    await writeFile(join(dir, manifestFile), text)
  }
  for (const file of files) {
    await mkdir(join(dir, file, '..'), { recursive: true })
    await writeFile(join(dir, file), '')
  }
  return dir
}

describe('discoverPlugins', () => {
  it('finds valid plugins in each source', async () => {
    await plugin('builtin/timer', manifest('kopo.timer'))
    await plugin('user/notes', manifest('dev.example.notes'))
    const found = await discoverPlugins([
      { dir: join(base, 'builtin'), builtIn: true },
      { dir: join(base, 'user'), builtIn: false },
    ])
    expect(found.map((p) => p.ok && [p.manifest.id, p.builtIn])).toEqual([
      ['kopo.timer', true],
      ['dev.example.notes', false],
    ])
  })

  it('ignores missing source folders and loose files', async () => {
    await mkdir(join(base, 'user'), { recursive: true })
    await writeFile(join(base, 'user', 'README.md'), 'hi')
    expect(await discoverPlugins([{ dir: join(base, 'nowhere'), builtIn: false }])).toEqual([])
    expect(await discoverPlugins([{ dir: join(base, 'user'), builtIn: false }])).toEqual([])
  })

  it('reports folders without a manifest or with a bad one', async () => {
    await plugin('user/a-empty', null, [])
    await plugin('user/b-broken', '{ "id": ')
    await plugin('user/c-invalid', manifest('timer'))
    const found = await discoverPlugins([{ dir: join(base, 'user'), builtIn: false }])
    expect(found.map((p) => !p.ok && p.problem.kind)).toEqual([
      'noManifest',
      'manifest',
      'manifest',
    ])
    const invalid = found[2]!
    expect(!invalid.ok && describeProblem(invalid.problem)).toBe(
      '1 error(s) in kopo-plugin.json: id id.format',
    )
  })

  it('keeps "kopo." ids for built-in plugins', async () => {
    await plugin('user/fake', manifest('kopo.timer'))
    const [found] = await discoverPlugins([{ dir: join(base, 'user'), builtIn: false }])
    expect(found?.ok).toBe(false)
  })

  it('accepts a manifest saved with a BOM', async () => {
    await plugin('user/bom', '﻿' + JSON.stringify(manifest('dev.example.bom')))
    const [found] = await discoverPlugins([{ dir: join(base, 'user'), builtIn: false }])
    expect(found?.ok).toBe(true)
  })

  it('checks that the files the manifest names exist', async () => {
    const actions = [
      { id: 'open', title: 'Open', icon: 'icons/open.svg', kind: 'panel', panel: 'panel.html' },
    ]
    await plugin('user/a', manifest('dev.example.a'), [])
    await plugin('user/b', manifest('dev.example.b', { contributes: { actions } }), [
      'main.js',
      'icons/open.svg',
    ])
    await plugin('user/c', manifest('dev.example.c', { contributes: { actions } }), [
      'main.js',
      'icons/open.svg',
      'panel.html',
    ])
    const found = await discoverPlugins([{ dir: join(base, 'user'), builtIn: false }])
    expect(found.map((p) => (p.ok ? 'ok' : p.problem))).toEqual([
      { kind: 'missingFile', path: 'main.js' },
      { kind: 'missingFile', path: 'panel.html' },
      'ok',
    ])
  })

  it('keeps the first plugin when two share an id', async () => {
    await plugin('one/timer', manifest('dev.example.timer'))
    await plugin('two/timer-copy', manifest('dev.example.timer'))
    const found = await discoverPlugins([
      { dir: join(base, 'one'), builtIn: false },
      { dir: join(base, 'two'), builtIn: false },
    ])
    expect(found[0]?.ok).toBe(true)
    expect(found[1]).toMatchObject({
      ok: false,
      dir: join(base, 'two', 'timer-copy'),
      problem: { kind: 'duplicate', id: 'dev.example.timer' },
    })
  })
})
