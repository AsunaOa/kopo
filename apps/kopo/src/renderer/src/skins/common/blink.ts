// Blinking from time alone, so the skin stays a plain function of the frame.
// Time is cut into slots of `every` seconds; each slot has one blink at a
// pseudo-random moment, and some slots a quick second one.

// 0 when the eyes are open, 1 when fully closed.
export function blinkClosure(time: number, every: number, duration: number): number {
  const slot = Math.floor(time / every)
  const start = slot * every + 0.3 + hash(slot) * (every - duration * 3 - 0.6)
  const double = hash(slot + 0.5) < 0.2
  return Math.max(
    lid(time - start, duration),
    double ? lid(time - start - duration * 1.8, duration) : 0,
  )
}

function lid(t: number, duration: number): number {
  if (t < 0 || t > duration) return 0
  return Math.sin((Math.PI * t) / duration)
}

// Repeatable value in [0, 1) for a number.
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
