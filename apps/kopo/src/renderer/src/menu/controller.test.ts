import { describe, expect, it } from 'vitest'
import { createArcMenu } from './controller'
import type { MenuItem } from './items'

const items: MenuItem[] = [
  { id: 'a/hello', label: 'Hello' },
  {
    id: 'notes/notes',
    label: 'Notes',
    children: [
      { id: 'notes/new', label: 'New note' },
      { id: 'notes/list', label: 'My notes' },
    ],
  },
]

function openMenu() {
  const menu = createArcMenu({ items, t: (key) => key, onOpenChange: () => undefined })
  menu.setPlacement({
    anchor: { x: 400, y: 500 },
    kopoRadius: 30,
    area: { x: 0, y: 0, width: 800, height: 600 },
    canvas: { width: 800, height: 600 },
  })
  menu.toggleFromKeyboard(true)
  for (let i = 0; i < 60; i += 1) menu.update(1 / 60)
  return menu
}

describe('arc menu groups', () => {
  it('runs a group bubble that is clicked', () => {
    const menu = openMenu()
    // Highlight the group, then let its bubbles pop out.
    expect(menu.key('right')).toBeUndefined()
    for (let i = 0; i < 60; i += 1) menu.update(1 / 60)
    const bubbles = menu.regions().slice(-2)
    expect(bubbles).toHaveLength(2)
    const second = bubbles[1]!
    const centre =
      second.kind === 'circle'
        ? { x: second.x, y: second.y }
        : { x: second.x + second.width / 2, y: second.y + second.height / 2 }
    const index = menu.iconAt(centre)
    expect(index).toBe(-2)
    expect(menu.activate(index!)?.id).toBe('notes/list')
  })
})
