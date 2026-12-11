import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {
    build: {
      // Optional dependencies are not externalized by default. uiohook-napi
      // loads a native prebuild relative to its own folder, so it cannot be bundled.
      externalizeDeps: { include: ['uiohook-napi'] },
    },
  },
  preload: {},
  renderer: {},
})
