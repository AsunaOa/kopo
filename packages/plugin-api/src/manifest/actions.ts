// contributes.actions: what the plugin puts in the arc menu.

import {
  checkKeys,
  checkUnique,
  field,
  index,
  isObject,
  namePattern,
  readPath,
  readString,
  type Issues,
} from './fields'
import type { ActionContribution } from './types'

const kinds = ['instant', 'panel'] as const
const common = ['id', 'title', 'icon', 'kind'] as const
const iconExtensions = ['.svg', '.png']

// Only used when the whole manifest is valid, so every field is set by then.
function readAction(issues: Issues, value: unknown, path: string): ActionContribution | undefined {
  if (!isObject(value)) {
    issues.add(path, 'expected.object')
    return undefined
  }

  const id = readString(issues, value, 'id', path, { required: true, max: 64 })
  if (id !== undefined && !namePattern.test(id)) issues.add(field(path, 'id'), 'name.format')
  const title = readString(issues, value, 'title', path, { required: true, max: 40 })
  const icon = readPath(issues, value, 'icon', path, iconExtensions)
  const kind = readString(issues, value, 'kind', path, { required: true, max: 20 })

  if (kind === 'panel') {
    checkKeys(issues, value, path, [...common, 'panel'])
    const panel = readPath(issues, value, 'panel', path, ['.html'])
    return { id, title, icon, kind, panel } as ActionContribution
  }
  if (kind === 'instant') {
    checkKeys(issues, value, path, common, ['panel'])
    return { id, title, icon, kind } as ActionContribution
  }
  if (kind !== undefined) {
    issues.add(field(path, 'kind'), 'value.notAllowed', { value: kind, allowed: kinds.join(', ') })
  }
  // Without a known kind, `panel` cannot be judged.
  checkKeys(issues, value, path, [...common, 'panel'])
  return undefined
}

// `ids` holds every action id found, even on an action with other problems,
// so activation events are not reported twice for the same mistake.
export function readActions(
  issues: Issues,
  list: unknown[],
  path: string,
): { actions: ActionContribution[]; ids: Set<string> } {
  const actions: ActionContribution[] = []
  const ids = new Set<string>()
  list.forEach((value, i) => {
    const at = index(path, i)
    const action = readAction(issues, value, at)
    if (action) actions.push(action)
    const id = isObject(value) ? value.id : undefined
    if (typeof id === 'string') checkUnique(issues, ids, id, field(at, 'id'))
  })
  return { actions, ids }
}
