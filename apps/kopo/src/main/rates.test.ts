import { describe, expect, it } from 'vitest'
import { cursorRate, frameRate } from './rates'

describe('rates', () => {
  it('polls the cursor at 30 Hz awake and 5 Hz asleep', () => {
    expect(cursorRate('idle')).toBe(30)
    expect(cursorRate('walk')).toBe(30)
    expect(cursorRate('fall')).toBe(30)
    expect(cursorRate('sleep')).toBe(5)
  })

  it('follows the cursor closely while dragging', () => {
    expect(cursorRate('drag')).toBe(60)
    expect(frameRate('drag')).toBe(60)
  })

  it('steps faster while falling and slower while asleep', () => {
    expect(frameRate('fall')).toBe(60)
    expect(frameRate('walk')).toBe(30)
    expect(frameRate('sleep')).toBe(5)
  })
})
