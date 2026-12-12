// What the arc menu shows: the actions of the enabled plugins, with their own
// icons, and the arrow to the next page.

import type { MenuEntry } from '../../../shared/companion'
import type { Glyph } from './glyphs'

export interface MenuItem {
  // "<plugin id>/<action id>", or the arrow's own id.
  id: string
  // Shown when the icon is highlighted. Plugin titles come as they are:
  // plugins ship their own strings.
  label: string
  glyph?: Glyph
  image?: HTMLImageElement
  // A group's actions (API 1.3), shown above it when it is highlighted.
  children?: MenuItem[]
}

// The arrow's label is translated where it is drawn.
export const nextPageItem: MenuItem = { id: 'kopo.next-page', label: '', glyph: 'arrow' }

const images = new Map<string, HTMLImageElement>()

function imageFor(url: string): HTMLImageElement | undefined {
  if (!url) return undefined
  let image = images.get(url)
  if (!image) {
    image = new Image()
    image.src = url
    images.set(url, image)
  }
  return image
}

export function menuItemsFrom(entries: readonly MenuEntry[]): MenuItem[] {
  // Icons of actions that are gone can go too.
  const used = new Set(
    entries.flatMap((entry) => [entry.icon, ...(entry.children ?? []).map((child) => child.icon)]),
  )
  for (const url of images.keys()) if (!used.has(url)) images.delete(url)
  const itemOf = (entry: MenuEntry): MenuItem => ({
    id: entry.key,
    label: entry.title,
    image: imageFor(entry.icon),
    ...(entry.children?.length ? { children: entry.children.map(itemOf) } : {}),
  })
  return entries.map(itemOf)
}
