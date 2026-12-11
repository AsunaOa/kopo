import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const preloads = {
  index: resolve(__dirname, 'src/preload/index.ts'),
  plugin: resolve(__dirname, 'src/preload/plugin.ts'),
}

export default defineConfig({
  main: {
    build: {
      // Optional dependencies are not externalized by default. uiohook-napi
      // loads a native prebuild relative to its own folder, so it cannot be bundled.
      externalizeDeps: { include: ['uiohook-napi'] },
    },
  },
  preload: {
    // The companion's bridge and the plugin runtimes' `window.kopo`.
    build: { rollupOptions: { input: preloads } },
  },
  renderer: {},
})
