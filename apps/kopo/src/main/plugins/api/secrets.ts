// kopo.secrets: strings encrypted with the system's secure storage
// (safeStorage), kept in userData/secrets.json by "<plugin id>/<key>". Never
// written in plain text: without secure storage, secrets cannot be set.

import { key as checkKey, text } from './args'
import { ApiError } from './errors'
import type { JsonFile } from '../../json-file'

export interface Cipher {
  available(): boolean
  encrypt(plain: string): Buffer
  decrypt(encrypted: Buffer): string
}

export interface SecretStore {
  get(id: string, key: unknown): Promise<string | undefined>
  set(id: string, key: unknown, value: unknown): Promise<void>
  remove(id: string, key: unknown): Promise<void>
  // Every secret of a removed plugin.
  removeAll(id: string): Promise<void>
  // Whether a secret is saved, without decrypting it (for the Hub).
  has(id: string, key: unknown): Promise<boolean>
}

interface SecretsFile {
  schemaVersion: 1
  secrets: Record<string, string>
}

const unavailable = () =>
  new ApiError('failed', 'Secure storage is not available on this computer.')

export function createSecretStore(file: JsonFile, cipher: Cipher): SecretStore {
  let loaded: Promise<SecretsFile> | undefined

  function data(): Promise<SecretsFile> {
    loaded ??= file.read().then((stored) => {
      const secrets: Record<string, string> = {}
      const raw = (stored as Partial<SecretsFile> | undefined)?.secrets
      if (typeof raw === 'object' && raw !== null) {
        for (const [name, value] of Object.entries(raw)) {
          if (typeof value === 'string') secrets[name] = value
        }
      }
      return { schemaVersion: 1, secrets }
    })
    return loaded
  }

  const slot = (id: string, rawKey: unknown) => `${id}/${checkKey(rawKey)}`

  return {
    async get(id, rawKey) {
      const name = slot(id, rawKey)
      const encrypted = (await data()).secrets[name]
      if (encrypted === undefined) return undefined
      if (!cipher.available()) throw unavailable()
      return cipher.decrypt(Buffer.from(encrypted, 'base64'))
    },
    async set(id, rawKey, value) {
      const name = slot(id, rawKey)
      const plain = text(value, 'The secret', 65536, true)
      if (!cipher.available()) throw unavailable()
      const stored = await data()
      stored.secrets[name] = cipher.encrypt(plain).toString('base64')
      await file.write(stored)
    },
    async remove(id, rawKey) {
      const name = slot(id, rawKey)
      const stored = await data()
      if (!Object.hasOwn(stored.secrets, name)) return
      delete stored.secrets[name]
      await file.write(stored)
    },
    async has(id, rawKey) {
      return Object.hasOwn((await data()).secrets, slot(id, rawKey))
    },
    async removeAll(id) {
      const stored = await data()
      const names = Object.keys(stored.secrets).filter((name) => name.startsWith(`${id}/`))
      if (names.length === 0) return
      for (const name of names) delete stored.secrets[name]
      await file.write(stored)
    },
  }
}
