// Declares `window.kopo` for plugin code. Import it once in a plugin:
//   import type {} from '@kopo/plugin-api/global'
// The main entry does not declare it, so apps that only use the types do not
// get a `kopo` global.

import type { KopoApi } from './api'

declare global {
  interface Window {
    kopo: KopoApi
  }
  const kopo: KopoApi
}

export {}
