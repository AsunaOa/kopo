import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const preloads = {
  index: resolve(__dirname, 'src/preload/index.ts'),
  plugin: resolve(__dirname, 'src/preload/plugin.ts'),
  hub: resolve(__dirname, 'src/preload/hub.ts'),
  chat: resolve(__dirname, 'src/preload/chat.ts'),
}

export default defineConfig(({ mode }) => {
  // `electron-vite build --mode security` builds the plugin security check
  // (test/security) instead of the app, into out/security.
  if (mode === 'security') {
    return {
      main: {
        build: {
          outDir: 'out/security/main',
          rollupOptions: { input: { index: resolve(__dirname, 'test/security/main.ts') } },
        },
      },
      preload: {
        build: {
          outDir: 'out/security/preload',
          rollupOptions: { input: { plugin: preloads.plugin } },
        },
      },
    }
  }
  return {
    main: {
      build: {
        // Optional dependencies are not externalized by default. uiohook-napi
        // loads a native prebuild relative to its own folder, so it cannot be bundled.
        externalizeDeps: { include: ['uiohook-napi'] },
      },
    },
    preload: {
      // The companion's, the Hub's and the chat's bridges, and the plugin runtimes' `window.kopo`.
      build: { rollupOptions: { input: preloads } },
    },
    // The companion, the Hub and the chat. preview.html is dev only and not built.
    renderer: {
      build: {
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'src/renderer/index.html'),
            hub: resolve(__dirname, 'src/renderer/hub.html'),
            chat: resolve(__dirname, 'src/renderer/chat.html'),
          },
        },
      },
    },
  }
})
