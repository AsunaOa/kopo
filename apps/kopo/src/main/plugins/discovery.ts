// Finds plugins: each folder with a kopo-plugin.json in one of the plugin
// folders. Reads and validates, starts nothing.

import { parseManifest, type ManifestIssue, type PluginManifest } from '@kopo/plugin-api/manifest'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

export const manifestFile = 'kopo-plugin.json'

export interface PluginSource {
  dir: string
  // Plugins that ship with Kopo. They may use "kopo." ids.
  builtIn: boolean
}

export type PluginProblem =
  | { kind: 'noManifest' }
  | { kind: 'manifest'; errors: ManifestIssue[] }
  // A file named in the manifest is not in the folder.
  | { kind: 'missingFile'; path: string }
  // Another folder already has a plugin with this id.
  | { kind: 'duplicate'; id: string }

export type FoundPlugin =
  | { ok: true; dir: string; builtIn: boolean; manifest: PluginManifest }
  | { ok: false; dir: string; builtIn: boolean; problem: PluginProblem }

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

async function subfolders(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    // A missing plugin folder just means no plugins there.
    return []
  }
}

function filesOf(manifest: PluginManifest): string[] {
  const files = [manifest.main]
  for (const action of manifest.contributes.actions) {
    files.push(action.icon)
    if (action.kind === 'panel') files.push(action.panel)
  }
  return files
}

// Reads and checks one plugin folder.
export async function readPlugin(dir: string, builtIn: boolean): Promise<FoundPlugin> {
  let text: string
  try {
    text = await readFile(join(dir, manifestFile), 'utf8')
  } catch {
    return { ok: false, dir, builtIn, problem: { kind: 'noManifest' } }
  }
  // A BOM is common in files saved by Windows editors.
  const result = parseManifest(text.replace(/^\uFEFF/, ''), { builtIn })
  if (!result.ok) {
    return { ok: false, dir, builtIn, problem: { kind: 'manifest', errors: result.errors } }
  }
  for (const file of filesOf(result.manifest)) {
    // Manifest paths are already checked to stay inside the folder.
    if (!(await isFile(join(dir, file)))) {
      return { ok: false, dir, builtIn, problem: { kind: 'missingFile', path: file } }
    }
  }
  return { ok: true, dir, builtIn, manifest: result.manifest }
}

// Sources are read in order; when two folders hold the same id, the first one
// wins and the other is reported.
export async function discoverPlugins(sources: readonly PluginSource[]): Promise<FoundPlugin[]> {
  const found: FoundPlugin[] = []
  const ids = new Set<string>()
  for (const source of sources) {
    for (const name of await subfolders(source.dir)) {
      const plugin = await readPlugin(join(source.dir, name), source.builtIn)
      if (plugin.ok && ids.has(plugin.manifest.id)) {
        found.push({
          ok: false,
          dir: plugin.dir,
          builtIn: plugin.builtIn,
          problem: { kind: 'duplicate', id: plugin.manifest.id },
        })
        continue
      }
      if (plugin.ok) ids.add(plugin.manifest.id)
      found.push(plugin)
    }
  }
  return found
}

// For logs. The Hub shows these in the user's language.
export function describeProblem(problem: PluginProblem): string {
  switch (problem.kind) {
    case 'noManifest':
      return `no ${manifestFile}`
    case 'manifest':
      return `${problem.errors.length} error(s) in ${manifestFile}: ${problem.errors
        .map((issue) => `${issue.path || '(file)'} ${issue.code}`)
        .join(', ')}`
    case 'missingFile':
      return `missing file ${problem.path}`
    case 'duplicate':
      return `another plugin already has the id ${problem.id}`
  }
}
