import type { ActionContribution } from '@kopo/plugin-api/manifest'
import { describe, expect, it } from 'vitest'
import { groupItems, topLevelActions } from './menu-actions'

const actions: ActionContribution[] = [
  { id: 'list', title: 'List', icon: 'i.svg', kind: 'panel', panel: 'p.html' },
  { id: 'new', title: 'New', icon: 'i.svg', kind: 'instant' },
  { id: 'notes', title: 'Notes', icon: 'i.svg', kind: 'group', items: ['new', 'list'] },
  { id: 'other', title: 'Other', icon: 'i.svg', kind: 'instant' },
]

describe('menu actions', () => {
  it('keeps grouped actions out of the top level', () => {
    expect(topLevelActions(actions).map((a) => a.id)).toEqual(['notes', 'other'])
  })

  it('gives a group its actions in its own order', () => {
    const group = actions[2]
    if (!group) throw new Error('no group')
    expect(groupItems(actions, group).map((a) => a.id)).toEqual(['new', 'list'])
    expect(groupItems(actions, actions[3] as ActionContribution)).toEqual([])
  })
})
