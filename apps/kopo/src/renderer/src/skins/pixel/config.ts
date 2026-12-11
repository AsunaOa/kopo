// Everything that gives the pixel skin its look. Sizes are in sprite pixels
// (one sprite pixel is `unit` CSS pixels on screen), times in seconds.

export interface PixelSkinConfig {
  id: string
  // CSS pixels per sprite pixel. Rounded to whole screen pixels when drawn.
  unit: number
  // The sprite canvas. Kopo stands at the bottom centre; the room above is for
  // the little marks (z, hearts, !).
  grid: { width: number; height: number }
  body: { width: number; height: number }
  feet: { spacing: number; width: number; height: number }
  ears: { spacing: number; height: number }
  // From the centre of the body.
  eyes: { spacing: number; y: number }
  mouth: { y: number }
  cheeks: { spacing: number; y: number }
  // Frames per second of the looping animations. Low on purpose: pixel art
  // reads better in a few clear steps than in smooth motion.
  fps: number
  breathing: { period: number; sleepPeriod: number }
  walk: { stepsPerSecond: number }
  blink: { every: number; duration: number }
  colors: {
    body: string
    outline: string
    feet: string
    eye: string
    cheek: string
    mouth: string
    mark: string
    heart: string
  }
}

export const pixelSkinConfig: PixelSkinConfig = {
  id: 'kopo.pixel',
  unit: 3,
  grid: { width: 34, height: 40 },
  body: { width: 20, height: 16 },
  feet: { spacing: 4, width: 4, height: 2 },
  ears: { spacing: 6, height: 3 },
  eyes: { spacing: 4, y: -1 },
  mouth: { y: 3 },
  cheeks: { spacing: 7, y: 2 },
  fps: 8,
  breathing: { period: 2.4, sleepPeriod: 4 },
  walk: { stepsPerSecond: 2.5 },
  blink: { every: 4, duration: 0.15 },
  colors: {
    body: '#b9a6f0',
    outline: '#2a2140',
    feet: '#2a2140',
    eye: '#2a2140',
    cheek: '#f28aaa',
    mouth: '#2a2140',
    mark: '#2a2140',
    heart: '#f0567f',
  },
}
