// Installs a plugin from a folder the user picked: checks it like Kopo checks
// any plugin, copies it into userData/plugins/<id>, and checks the copy. The
// plugin is not enabled here; the Hub asks the user first.
//
// Links (symlinks, junctions) are not copied: the copy only holds real files
// from inside the folder. Removing only deletes folders inside the plugins
// folder.

import { lstat, mkdir, readdir, rename, rm, copyFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { readPlugin, type FoundPlugin, type PluginProblem } from './discovery'

export const installLimits = { files: 2000, bytes: 50 * 1024 * 1024 }

export type InstallResult =
  | { ok: true; plugin: Extract<FoundPlugin, { ok: true }> }
  // The folder is not a valid plugin.
  | { ok: false; reason: 'problem'; problem: PluginProblem }
  // A plugin with this id is already there (built-in or installed).
  | { ok: false; reason: 'exists'; id: string }
  | { ok: false; reason: 'tooBig' }
  // The folder is already in the plugins folder.
  | { ok: false; reason: 'alreadyHere' }
  | { ok: false; reason: 'failed' }

interface Item {
  path: string
  kind: 'dir' | 'file'
}

// Every directory and file under `root` (relative paths), links left out.
async function listFiles(root: string, limits: typeof installLimits): Promise<Item[] | 'tooBig'> {
  const items: Item[] = []
  let bytes = 0
  async function walk(rel: string): Promise<boolean> {
    for (const entry of await readdir(join(root, rel), { withFileTypes: true })) {
      const path = rel ? join(rel, entry.name) : entry.name
      const info = await lstat(join(root, path))
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        items.push({ path, kind: 'dir' })
        if (!(await walk(path))) return false
      } else if (info.isFile()) {
        bytes += info.size
        items.push({ path, kind: 'file' })
        if (items.length > limits.files || bytes > limits.bytes) return false
      }
    }
    return true
  }
  return (await walk('')) ? items : 'tooBig'
}

export function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

export async function installPlugin(
  source: string,
  pluginsDir: string,
  isTaken: (id: string) => boolean,
  limits = installLimits,
): Promise<InstallResult> {
  if (isInside(pluginsDir, source)) return { ok: false, reason: 'alreadyHere' }
  const found = await readPlugin(source, false)
  if (!found.ok) return { ok: false, reason: 'problem', problem: found.problem }
  const { id } = found.manifest
  const target = join(pluginsDir, id)
  if (isTaken(id)) return { ok: false, reason: 'exists', id }
  try {
    await lstat(target)
    return { ok: false, reason: 'exists', id }
  } catch {
    // Free: go on.
  }

  const items = await listFiles(source, limits).catch(() => undefined)
  if (items === 'tooBig') return { ok: false, reason: 'tooBig' }
  if (!items) return { ok: false, reason: 'failed' }

  // Copied next to its final place, then renamed, so a half copy never looks
  // like a plugin.
  const temporary = join(pluginsDir, `.installing-${id}-${Date.now()}`)
  try {
    await mkdir(temporary, { recursive: true })
    for (const item of items) {
      if (item.kind === 'dir') await mkdir(join(temporary, item.path), { recursive: true })
      else await copyFile(join(source, item.path), join(temporary, item.path))
    }
    await rename(temporary, target)
  } catch {
    await rm(temporary, { recursive: true, force: true }).catch(() => undefined)
    return { ok: false, reason: 'failed' }
  }

  // A file the manifest needs may have been a link that was left out.
  const copy = await readPlugin(target, false)
  if (!copy.ok) {
    await rm(target, { recursive: true, force: true }).catch(() => undefined)
    return { ok: false, reason: 'problem', problem: copy.problem }
  }
  return { ok: true, plugin: copy }
}

// Deletes an installed plugin's folder. Refuses anything outside `pluginsDir`.
export async function removePluginFolder(pluginsDir: string, dir: string): Promise<void> {
  if (!isInside(pluginsDir, dir)) throw new Error(`${dir} is not in the plugins folder`)
  await rm(dir, { recursive: true, force: true })
}
