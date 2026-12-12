// A JSON file written safely: one write at a time, to a temporary file first
// and then renamed over the old one, so a crash never leaves half a file.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface JsonFile {
  // undefined when the file is missing or not valid JSON.
  read(): Promise<unknown>
  write(value: unknown): Promise<void>
}

export function createJsonFile(path: string): JsonFile {
  let queue: Promise<unknown> = Promise.resolve()

  return {
    async read() {
      try {
        return JSON.parse(await readFile(path, 'utf8')) as unknown
      } catch {
        return undefined
      }
    },
    write(value) {
      const text = JSON.stringify(value, null, 2)
      const next = queue.then(async () => {
        await mkdir(dirname(path), { recursive: true })
        const temporary = `${path}.tmp`
        await writeFile(temporary, text)
        await rename(temporary, path)
      })
      // A failed write must not block the ones after it.
      queue = next.catch(() => undefined)
      return next
    },
  }
}
