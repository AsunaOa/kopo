import { describe, expect, it } from 'vitest'
import { dotLift } from './thinking'

describe('thinking dots', () => {
  it('hop one after the other, then rest', () => {
    expect(dotLift(0)).toEqual([1, 0, 0])
    expect(dotLift(0.3)).toEqual([0, 1, 0])
    expect(dotLift(0.6)).toEqual([0, 0, 1])
    expect(dotLift(1)).toEqual([0, 0, 0])
    // The cycle repeats.
    expect(dotLift(1.24 + 0.3)).toEqual([0, 1, 0])
  })
})
