// A stand-in for CanvasRenderingContext2D in tests: it records the calls and
// rejects what the real one rejects (negative radii), so drawing code can be
// run without a browser.

export interface RecordedCall {
  name: string
  args: unknown[]
}

export function fakeContext(): { ctx: CanvasRenderingContext2D; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  const state: Record<string | symbol, unknown> = {}
  let transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    arc(...args) {
      if ((args[2] as number) < 0) throw new RangeError('The radius provided is negative.')
      return undefined
    },
    measureText: (text) => ({ width: String(text).length * 7 }),
    getTransform: () => ({ ...transform }),
    setTransform(...args) {
      const [a, b, c, d, e, f] = args as number[]
      transform = { a: a ?? 1, b: b ?? 0, c: c ?? 0, d: d ?? 1, e: e ?? 0, f: f ?? 0 }
      return undefined
    },
  }
  const ctx = new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key]
      if (typeof key !== 'string') return undefined
      return (...args: unknown[]) => {
        calls.push({ name: key, args })
        return methods[key]?.(...args)
      }
    },
    set(target, key, value) {
      target[key] = value
      return true
    },
  })
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}
