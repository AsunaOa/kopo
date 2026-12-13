// Chat text in Kopo's pixel font, as in its speech bubbles: each paragraph is
// drawn on a canvas, every font pixel a whole number of screen pixels. A
// paragraph with a character the font does not know (emoji, other scripts)
// falls back to the system font, so nothing is ever lost.

import { wrapText } from '../../../shared/bubble'
import { canDrawPixelText, lineRows, pixelTextRuns, pixelTextWidth } from '../pixel-font'

// CSS pixels per font pixel, as in speech bubbles.
export const fontPixel = 2

// The paragraphs of a message: blank lines and line breaks are kept, other
// runs of spaces are not. Markdown marks the model may still write are
// dropped, since the bubble cannot show them. Pure.
export function paragraphsOf(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\*\*|__|`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .split('\n')
    .map((line) => line.trim())
}

// Glues French high punctuation (" ?", " !", " :", " ;", " »") and "« " to
// their word, so a line never starts with a lone "?".
const glue = '\u0001'

// The lines of a paragraph that fit in `width` CSS pixels. Pure.
export function pixelLines(paragraph: string, width: number, dot = fontPixel): string[] {
  if (!paragraph) return ['']
  const glued = paragraph.replace(/ (?=[?!:;»])/g, glue).replace(/« /g, `«${glue}`)
  const measure = (text: string) => pixelTextWidth(text.replaceAll(glue, ' '))
  return wrapText(glued, Math.floor(width / dot), measure, Number.POSITIVE_INFINITY).map((line) =>
    line.replaceAll(glue, ' '),
  )
}

export function renderText(text: string, width: number, color: string): HTMLElement {
  const box = document.createElement('div')
  box.className = 'text'
  const ratio = window.devicePixelRatio || 1
  // Screen pixels per font pixel, whole.
  const dot = Math.max(1, Math.round(fontPixel * ratio))
  const cssDot = dot / ratio
  for (const paragraph of paragraphsOf(text)) {
    if (!canDrawPixelText(paragraph)) {
      const plain = document.createElement('p')
      plain.className = 'plain'
      plain.textContent = paragraph
      box.append(plain)
      continue
    }
    const lines = pixelLines(paragraph, width, cssDot)
    const lineHeight = (lineRows + 1) * dot
    const canvas = document.createElement('canvas')
    const widest = Math.max(1, ...lines.map((line) => pixelTextWidth(line) * dot))
    canvas.width = widest
    canvas.height = paragraph ? lines.length * lineHeight : Math.round(lineHeight / 2)
    canvas.style.width = `${widest / ratio}px`
    canvas.style.height = `${canvas.height / ratio}px`
    canvas.setAttribute('aria-hidden', 'true')
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = color
      lines.forEach((line, index) => {
        for (const [x, y, length] of pixelTextRuns(line)) {
          ctx.fillRect(x * dot, index * lineHeight + y * dot, length * dot, dot)
        }
      })
    }
    box.append(canvas)
  }
  // The words themselves, for screen readers (the canvases are hidden from them).
  const words = document.createElement('span')
  words.className = 'sr-only'
  words.textContent = text
  box.append(words)
  return box
}
