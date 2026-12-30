import { describe, expect, it } from 'vitest'
import { arcCells, brightArc } from './listening'

describe('the listening arcs', () => {
  it('come in towards Kopo, then rest', () => {
    const seen = [0.1, 0.3, 0.5, 0.7, 0.9].map(brightArc)
    expect(seen).toEqual([2, 1, 0, undefined, 2])
  })

  it('are open towards Kopo', () => {
    expect(arcCells(3)).toEqual([
      [0, -1],
      [1, 0],
      [0, 1],
    ])
    expect(arcCells(7)).toHaveLength(7)
  })
})
