// Turns the validator's manifest errors into text in the user's language, for
// the Hub. The texts live in the i18n dictionaries under "manifest.<code>".

import type { ManifestIssue, ManifestIssueCode } from '@kopo/plugin-api/manifest'
import type { MessageKey, Translate } from './i18n'

export function manifestIssueKey(code: ManifestIssueCode): MessageKey {
  return `manifest.${code}` as MessageKey
}

export function manifestIssueText(issue: ManifestIssue, t: Translate): string {
  const message = t(manifestIssueKey(issue.code), issue.params)
  return issue.path ? t('manifest.at', { path: issue.path, message }) : message
}
