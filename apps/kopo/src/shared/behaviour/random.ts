// Seeded random numbers (mulberry32). The seed lives in the state, so the
// engine stays pure and a test can replay the same run.

// Returns a number in [0, 1) and the next seed.
export function nextRandom(seed: number): [value: number, seed: number] {
  const next = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(next ^ (next >>> 15), 1 | next)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next]
}
