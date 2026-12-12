// Speech bubbles: how long one stays and how its text wraps. Pure, shared by
// the main process (duration) and the companion renderer (layout).

export const bubbleLimits = {
  // Characters a plugin may put in one bubble.
  maxLength: 200,
  minMs: 1500,
  maxMs: 15000,
} as const

// About the time it takes to read the text, between 2.5 and 10 seconds.
export function bubbleDuration(text: string): number {
  return Math.round(Math.min(10000, Math.max(2500, 1500 + text.length * 60)))
}

// Splits the text into lines no wider than `maxWidth`, breaking between words.
// A word longer than a line is cut where it overflows. At most `maxLines`
// lines; the last one ends with an ellipsis when text is left over.
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
  maxLines = 4,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''

  for (let word of words) {
    while (measure(word) > maxWidth && word.length > 1) {
      // Too long for any line: cut it.
      if (line) {
        lines.push(line)
        line = ''
      }
      let cut = word.length - 1
      while (cut > 1 && measure(word.slice(0, cut)) > maxWidth) cut--
      lines.push(word.slice(0, cut))
      word = word.slice(cut)
    }
    const candidate = line ? `${line} ${word}` : word
    if (measure(candidate) <= maxWidth) {
      line = candidate
    } else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)

  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = `${kept[maxLines - 1]}…`
  while (measure(last) > maxWidth && last.length > 1) last = `${last.slice(0, -2)}…`
  kept[maxLines - 1] = last
  return kept
}
