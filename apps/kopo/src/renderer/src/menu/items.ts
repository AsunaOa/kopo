// What the arc menu shows. Stand-ins until plugin actions exist: each one only
// closes the menu and makes Kopo hop. Eight of them, so the second page and
// the arrow can be tried.

import type { MessageKey } from '../../../shared/i18n'
import type { Glyph } from './glyphs'

export interface MenuItem {
  id: string
  label: MessageKey
  glyph: Glyph
}

export const dummyItems: readonly MenuItem[] = [
  { id: 'dummy.timer', label: 'arc.dummy.timer', glyph: 'clock' },
  { id: 'dummy.notes', label: 'arc.dummy.notes', glyph: 'lines' },
  { id: 'dummy.clipboard', label: 'arc.dummy.clipboard', glyph: 'clipboard' },
  { id: 'dummy.chat', label: 'arc.dummy.chat', glyph: 'bubble' },
  { id: 'dummy.hello', label: 'arc.dummy.hello', glyph: 'star' },
  { id: 'dummy.music', label: 'arc.dummy.music', glyph: 'note' },
  { id: 'dummy.weather', label: 'arc.dummy.weather', glyph: 'sun' },
  { id: 'dummy.favourites', label: 'arc.dummy.favourites', glyph: 'heart' },
]

export const nextPageItem: MenuItem = { id: 'kopo.next-page', label: 'arc.next', glyph: 'arrow' }
