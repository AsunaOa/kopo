// What plugins show on Kopo for as long as they want: a status bubble
// (kopo.ui.setStatus) and an activity (kopo.ui.setActivity). Each page that
// set something owns it until it clears it or closes. When several pages
// want something, the last one to set it is shown.

import type { KopoActivity } from '@kopo/plugin-api/api'

export interface Presence {
  status: string | null
  activity: KopoActivity | null
}

export interface PresenceTracker {
  setStatus(pageId: number, text: string | null): void
  setActivity(pageId: number, activity: KopoActivity | null): void
  pageClosed(pageId: number): void
  current(): Presence
}

export function createPresenceTracker(onChange: (presence: Presence) => void): PresenceTracker {
  // Insertion order is the order things were set: the last entry wins.
  const statuses = new Map<number, string>()
  const activities = new Map<number, KopoActivity>()
  let shown: Presence = { status: null, activity: null }

  const last = <T>(map: Map<number, T>): T | null => {
    let value: T | null = null
    for (const item of map.values()) value = item
    return value
  }

  function update(): void {
    const next: Presence = { status: last(statuses), activity: last(activities) }
    if (next.status === shown.status && next.activity === shown.activity) return
    shown = next
    onChange(next)
  }

  function put<T>(map: Map<number, T>, pageId: number, value: T | null): void {
    map.delete(pageId)
    if (value !== null) map.set(pageId, value)
    update()
  }

  return {
    setStatus: (pageId, text) => put(statuses, pageId, text),
    setActivity: (pageId, activity) => put(activities, pageId, activity),
    pageClosed(pageId) {
      statuses.delete(pageId)
      activities.delete(pageId)
      update()
    },
    current: () => shown,
  }
}
