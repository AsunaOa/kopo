// Why a plugin folder could not be loaded. Found by the core, shown by the Hub.

import type { ManifestIssue } from '@kopo/plugin-api/manifest'
import type { Translate } from './i18n'
import { manifestIssueText } from './manifest-errors'

export type PluginProblem =
  | { kind: 'noManifest' }
  | { kind: 'manifest'; errors: ManifestIssue[] }
  // A file named in the manifest is not in the folder.
  | { kind: 'missingFile'; path: string }
  // Another folder already has a plugin with this id.
  | { kind: 'duplicate'; id: string }

// One line per problem, in the user's language.
export function problemLines(problem: PluginProblem, t: Translate): string[] {
  switch (problem.kind) {
    case 'noManifest':
      return [t('plugins.problem.noManifest')]
    case 'missingFile':
      return [t('plugins.problem.missingFile', { path: problem.path })]
    case 'duplicate':
      return [t('plugins.problem.duplicate', { id: problem.id })]
    case 'manifest':
      return problem.errors.map((issue) => manifestIssueText(issue, t))
  }
}
