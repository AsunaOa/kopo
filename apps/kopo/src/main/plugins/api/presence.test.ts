import { describe, expect, it, vi } from 'vitest'
import { createPresenceTracker } from './presence'

describe('presence', () => {
  it('shows the last status and activity set, and only tells changes', () => {
    const onChange = vi.fn()
    const presence = createPresenceTracker(onChange)
    presence.setStatus(1, '12:00')
    presence.setStatus(1, '11:59')
    presence.setStatus(1, '11:59')
    presence.setActivity(1, 'waiting')
    expect(presence.current()).toEqual({ status: '11:59', activity: 'waiting' })
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it('goes back to the previous page when the last one clears or closes', () => {
    const presence = createPresenceTracker(() => {})
    presence.setStatus(1, 'one')
    presence.setStatus(2, 'two')
    expect(presence.current().status).toBe('two')
    presence.setStatus(2, null)
    expect(presence.current().status).toBe('one')
    presence.setStatus(2, 'two')
    presence.setActivity(2, 'waiting')
    presence.pageClosed(2)
    expect(presence.current()).toEqual({ status: 'one', activity: null })
    presence.pageClosed(1)
    expect(presence.current()).toEqual({ status: null, activity: null })
  })

  it('moves a page that sets again to the front', () => {
    const presence = createPresenceTracker(() => {})
    presence.setStatus(1, 'a')
    presence.setStatus(2, 'b')
    presence.setStatus(1, 'c')
    expect(presence.current().status).toBe('c')
  })
})
