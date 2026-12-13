// The arc menu entry that opens the chat: a small pixel speech bubble with
// three dots, drawn from a grid like the logo, so there is no image file.

import { assistantMenuKey, type MenuEntry } from '../../shared/companion'

const grid = [
  '.##########.',
  '#..........#',
  '#..........#',
  '#..#..#..#.#',
  '#..........#',
  '#..........#',
  '.###.######.',
  '...##.......',
  '...#........',
]

function iconUrl(): string {
  let rects = ''
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#') rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`
    }
  })
  // The inside, so the bubble is not see-through over the icon's circle.
  const fill = '<rect x="1" y="1" width="10" height="5" fill="#fbf8ff"/>'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -2 14 14" shape-rendering="crispEdges">${fill}<g fill="#2a2140">${rects}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function assistantMenuEntry(title: string): MenuEntry {
  return { key: assistantMenuKey, title, icon: iconUrl() }
}
