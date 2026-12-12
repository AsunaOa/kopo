import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { describeProblem, discoverPlugins } from './discovery'

// The repository's plugins folder, as Kopo reads it in development.
const builtInDir = join(__dirname, '..', '..', '..', '..', '..', 'plugins')

describe('built-in plugins', () => {
  it('all load, with "kopo." ids', async () => {
    const found = await discoverPlugins([{ dir: builtInDir, builtIn: true }])
    expect(found.length).toBeGreaterThan(0)
    for (const plugin of found) {
      if (!plugin.ok) throw new Error(`${plugin.dir}: ${describeProblem(plugin.problem)}`)
      expect(plugin.manifest.id.startsWith('kopo.')).toBe(true)
    }
  })

  it('include hello-kopo with its instant action and no permission', async () => {
    const found = await discoverPlugins([{ dir: builtInDir, builtIn: true }])
    const hello = found.find((plugin) => plugin.ok && plugin.manifest.id === 'kopo.hello')
    expect(hello?.ok).toBe(true)
    if (!hello?.ok) return
    expect(hello.manifest.permissions).toEqual([])
    expect(hello.manifest.contributes.actions).toEqual([
      { id: 'hello', title: 'Say hello', icon: 'icon.svg', kind: 'instant' },
    ])
  })
})
