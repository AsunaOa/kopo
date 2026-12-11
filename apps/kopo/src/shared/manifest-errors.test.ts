import { manifestIssueCodes, validateManifest } from '@kopo/plugin-api/manifest'
import { describe, expect, it } from 'vitest'
import en from './i18n/en.json'
import { createTranslator } from './i18n'
import { manifestIssueKey, manifestIssueText } from './manifest-errors'

describe('manifest error texts', () => {
  it('has an English text for every error code', () => {
    for (const code of manifestIssueCodes) {
      expect(Object.keys(en), code).toContain(manifestIssueKey(code))
    }
  })

  it('writes the path and the message in the chosen language', () => {
    const result = validateManifest({
      id: 'dev.example.timer',
      name: 'Timer',
      version: '1.0.0',
      kopoApi: '^2',
      main: 'main.js',
    })
    expect(result.ok).toBe(false)
    const issue = !result.ok ? result.errors[0]! : undefined
    expect(manifestIssueText(issue!, createTranslator('en'))).toBe(
      'kopoApi: This plugin needs plugin API ^2, but this Kopo supports 1.0.0. Update Kopo to use it.',
    )
    expect(manifestIssueText(issue!, createTranslator('fr'))).toBe(
      "kopoApi : Ce plugin demande l'API plugin ^2, mais ce Kopo prend en charge la 1.0.0. Mettez Kopo à jour pour l'utiliser.",
    )
  })

  it('leaves out the path for the whole file', () => {
    const t = createTranslator('en')
    expect(manifestIssueText({ path: '', code: 'expected.object' }, t)).toBe('Must be an object.')
  })
})
