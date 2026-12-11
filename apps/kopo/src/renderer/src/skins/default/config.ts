// Everything that gives the default skin its look. A new skin in the same
// style can start by changing these values only.
//
// Units are CSS pixels, measured from Kopo's feet (the bottom centre of its
// box), with y growing downwards. Times are in seconds.

export interface DefaultSkinConfig {
  id: string
  size: { width: number; height: number }
  body: {
    width: number
    height: number
    // Gap between the floor and the bottom of the body, where the feet show.
    lift: number
    // Superellipse exponents: higher is boxier. The bottom is flatter than the top.
    topRoundness: number
    bottomRoundness: number
    // How much wider the bottom is than the top (0 for straight sides).
    pear: number
    outlineWidth: number
  }
  feet: { spacing: number; width: number; height: number }
  // Offsets below are from the centre of the body.
  eyes: {
    spacing: number
    y: number
    width: number
    height: number
    // How far the eyes move inside the face when Kopo looks around.
    look: { x: number; y: number }
  }
  // How far the whole face (eyes, cheeks, mouth) moves, so Kopo seems to turn its head.
  faceTurn: { x: number; y: number }
  cheeks: { spacing: number; y: number; width: number; height: number }
  mouth: { y: number; width: number }
  sprout: { height: number; leafLength: number; leafWidth: number }
  breathing: { period: number; amount: number; sleepPeriod: number; sleepAmount: number }
  walk: { stepsPerSecond: number; bob: number; footLift: number; lean: number }
  blink: { every: number; duration: number }
  colors: {
    bodyLight: string
    bodyMid: string
    bodyDark: string
    outline: string
    shine: string
    feet: string
    shadow: string
    eye: string
    catchlight: string
    cheek: string
    mouth: string
    mouthInside: string
    tongue: string
    stem: string
    leaf: string
    leafVein: string
    sleepMark: string
    heart: string
  }
}

export const defaultSkinConfig: DefaultSkinConfig = {
  id: 'kopo.default',
  size: { width: 84, height: 96 },
  body: {
    width: 76,
    height: 66,
    lift: 5,
    topRoundness: 2.1,
    bottomRoundness: 2.8,
    pear: 0.07,
    outlineWidth: 1.5,
  },
  feet: { spacing: 14, width: 13, height: 8 },
  eyes: { spacing: 14, y: -3, width: 9.4, height: 13, look: { x: 3.5, y: 2.5 } },
  faceTurn: { x: 3, y: 2 },
  cheeks: { spacing: 24, y: 6, width: 12, height: 7 },
  mouth: { y: 9, width: 8 },
  sprout: { height: 14, leafLength: 11, leafWidth: 6 },
  breathing: { period: 3.4, amount: 0.018, sleepPeriod: 5.5, sleepAmount: 0.04 },
  walk: { stepsPerSecond: 2.6, bob: 2.2, footLift: 3.5, lean: 0.07 },
  blink: { every: 3.8, duration: 0.15 },
  colors: {
    bodyLight: '#c4f5e5',
    bodyMid: '#8ddcc4',
    bodyDark: '#5cbca2',
    outline: 'rgba(32, 88, 76, 0.55)',
    shine: 'rgba(255, 255, 255, 0.75)',
    feet: '#62bfa6',
    shadow: 'rgba(14, 36, 32, 0.22)',
    eye: '#1d2a29',
    catchlight: '#ffffff',
    cheek: 'rgba(255, 150, 172, 0.8)',
    mouth: '#1d2a29',
    mouthInside: '#8f3446',
    tongue: '#ff8a9a',
    stem: '#4f9a55',
    leaf: '#93d97f',
    leafVein: 'rgba(60, 130, 70, 0.6)',
    sleepMark: 'rgba(124, 166, 158, 0.95)',
    heart: '#ff7d99',
  },
}
