// Plugin panels look like Kopo's speech bubbles: a pixel outline with notched
// corners and a stepped tail that points at Kopo. The core draws this frame
// itself, with a stylesheet it adds to every panel page, so every plugin gets
// it without doing anything. Pure, so it can be tested.

import type { Rect, Size } from '../../shared/geometry'
import { bubbleStyle } from '../../shared/bubble-style'
import { panelBounds } from './panel-bounds'

// Bubble pixels of the tail beyond the outline.
const tailCells = 3

export interface PanelFrame {
  // "bubble": a speech bubble around the page. "none": no frame and no
  // background, only the close cross (panel actions with "frame": "none").
  style: 'bubble' | 'none'
  // The side of the panel Kopo is on: the tail is there.
  side: 'left' | 'right'
  // CSS pixels from the top of the window to the middle of the tail.
  tailY: number
}

export interface PanelPlacement {
  bounds: Rect
  frame: PanelFrame
}

export const tailWidth = tailCells * bubbleStyle.cell

// The panel beside Kopo, its window wider by the tail, the tail at the
// height of Kopo's eyes when it can.
export function placePanelFrame(
  kopo: Rect,
  size: Size,
  workArea: Rect,
  style: PanelFrame['style'] = 'bubble',
): PanelPlacement {
  const bounds = panelBounds(
    kopo,
    { width: size.width + tailWidth, height: size.height },
    workArea,
    2,
  )
  const side = bounds.x + bounds.width / 2 >= kopo.x + kopo.width / 2 ? 'left' : 'right'
  const cell = bubbleStyle.cell
  const eyes = kopo.y + kopo.height * 0.4 - bounds.y
  const tailY = Math.round(Math.min(Math.max(eyes, 6 * cell), bounds.height - 6 * cell))
  return { bounds, frame: { style, side, tailY } }
}

type Cell = 'outline' | 'fill' | null

// The tail, drawn pointing left: column 0 is the tip, the last column sits on
// the panel's outline and opens it. Five rows, centred on row 2.
export function tailCellsPointingLeft(): Cell[][] {
  const columns = tailCells + 1
  const rows: Cell[][] = []
  for (let y = 0; y < 5; y++) {
    const distance = Math.abs(y - 2)
    const row: Cell[] = []
    for (let x = 0; x < columns; x++) {
      // Rows that are fill in this column: none at the tip, then wider.
      const half = x - 1
      let cell: Cell = null
      if (x === 0) cell = distance === 0 ? 'outline' : null
      else if (distance <= Math.min(half, 1)) cell = 'fill'
      else if (distance === Math.min(half, 1) + 1) cell = 'outline'
      row.push(cell)
    }
    rows.push(row)
  }
  return rows
}

function svg(width: number, height: number, rects: string): string {
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" shape-rendering="crispEdges">${rects}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(source)}")`
}

function tailImage(side: PanelFrame['side']): string {
  const cell = bubbleStyle.cell
  const cells = tailCellsPointingLeft()
  const columns = cells[0]?.length ?? 0
  let rects = ''
  cells.forEach((row, y) =>
    row.forEach((value, x) => {
      if (!value) return
      const column = side === 'left' ? x : columns - 1 - x
      const color = value === 'outline' ? bubbleStyle.outline : bubbleStyle.fill
      rects += `<rect x="${column * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${color}"/>`
    }),
  )
  return svg(columns * cell, cells.length * cell, rects)
}

// Nine cells: the corners stay empty (the notch), the edges are the outline.
function outlineImage(): string {
  const cell = bubbleStyle.cell
  const ink = bubbleStyle.outline
  const rects = [
    [1, 0],
    [0, 1],
    [2, 1],
    [1, 2],
  ]
    .map(
      ([x = 0, y = 0]) =>
        `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${ink}"/>`,
    )
    .join('')
  return svg(3 * cell, 3 * cell, rects)
}

// The close button, a pixel cross in the top right corner of the bubble,
// always, so plugins know where to leave room. The core draws it with the
// frame and catches the clicks on it, so the page cannot hide or move it
// with its own script. In CSS pixels, from the window's top left.
export function closeBox(frame: PanelFrame, windowWidth: number): Rect {
  const cell = bubbleStyle.cell
  const size = 5 * cell
  const margin = 2 * cell
  // The tail takes the window's right edge when Kopo is on the right.
  const right = frame.side === 'right' ? windowWidth - tailWidth : windowWidth
  const x = right - cell - margin - size
  return { x, y: cell + margin, width: size, height: size }
}

function crossImage(): string {
  const cell = bubbleStyle.cell
  let rects = ''
  for (let i = 0; i < 5; i++) {
    for (const x of new Set([i, 4 - i])) {
      rects += `<rect x="${x * cell}" y="${i * cell}" width="${cell}" height="${cell}" fill="${bubbleStyle.outline}"/>`
    }
  }
  return svg(5 * cell, 5 * cell, rects)
}

// The stylesheet added to a panel page. The page's body becomes the inside of
// the bubble and scrolls on its own; its background stays the bubble's
// unless the plugin sets one.
export function panelFrameCss(frame: PanelFrame, windowWidth: number): string {
  const close = closeBox(frame, windowWidth)
  const cross = `
html::after {
  content: '';
  position: fixed;
  z-index: 2147483647;
  left: ${close.x}px;
  top: ${close.y}px;
  width: ${close.width}px;
  height: ${close.height}px;
  background: ${crossImage()} no-repeat;
  pointer-events: none;
}
`
  if (frame.style === 'none') {
    // Nothing but the page over the desktop. The cross gets a light patch
    // with an outline so it shows on any background.
    return `
html,
body {
  background: transparent !important;
}
body {
  margin: 0 !important;
}
${cross}
html::after {
  outline: ${bubbleStyle.cell}px solid ${bubbleStyle.fill};
  background-color: ${bubbleStyle.fill};
}
`
  }
  const cell = bubbleStyle.cell
  const tailHeight = 5 * cell
  const tailOuter = tailWidth + cell
  const inset = frame.side === 'left' ? `0 0 0 ${tailWidth}px` : `0 ${tailWidth}px 0 0`
  const tailSide = frame.side === 'left' ? 'left: 0;' : 'right: 0;'
  // A transparent html lets the body's background spread over the whole
  // window (CSS background propagation), filling the corners and the tail's
  // strip. An empty image on html stops that.
  return `
html {
  background: linear-gradient(transparent, transparent) !important;
  overflow: hidden !important;
}
body {
  position: fixed !important;
  inset: ${inset} !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  overflow: auto;
  border: ${cell}px solid transparent !important;
  border-image: ${outlineImage()} ${cell} !important;
  background-color: ${bubbleStyle.fill};
  background-clip: padding-box !important;
}
html::before {
  content: '';
  position: fixed;
  z-index: 2147483647;
  ${tailSide}
  top: ${frame.tailY - tailHeight / 2}px;
  width: ${tailOuter}px;
  height: ${tailHeight}px;
  background: ${tailImage(frame.side)} no-repeat;
  pointer-events: none;
}
${cross}`
}
