import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['**/node_modules/', '**/out/', '**/dist/', '**/release/', '**/coverage/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,js,mjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['apps/kopo/src/renderer/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Plugins run in a sandboxed page with `kopo` and no Node.
    files: ['plugins/**/*.js'],
    languageOptions: { globals: { ...globals.browser, kopo: 'readonly' } },
  },
  prettier,
)
