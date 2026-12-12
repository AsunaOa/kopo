// Which of a plugin's actions take their own place in the arc menu: all of
// them but those inside a group (API 1.3), which show above their group.

import type { ActionContribution } from '@kopo/plugin-api/manifest'

export function topLevelActions(actions: readonly ActionContribution[]): ActionContribution[] {
  const grouped = new Set(
    actions.flatMap((action) => (action.kind === 'group' ? action.items : [])),
  )
  return actions.filter((action) => !grouped.has(action.id))
}

// The actions a group shows, in its order. Unknown ids are skipped (the
// manifest check already refuses them).
export function groupItems(
  actions: readonly ActionContribution[],
  group: ActionContribution,
): ActionContribution[] {
  if (group.kind !== 'group') return []
  return group.items.flatMap((id) => {
    const action = actions.find((item) => item.id === id)
    return action && action.kind !== 'group' ? [action] : []
  })
}
