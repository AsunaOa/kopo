// Everything that gives the liquid skin its look and feel. Units are CSS
// pixels from Kopo's feet (y down), times in seconds.

import type { BlobConfig } from './blob'

export interface LiquidSkinConfig {
  id: string
  size: { width: number; height: number }
  blob: BlobConfig
  // How far the centre of the rest shape sits above the floor, in radii. Under
  // 1, so the bottom presses a little on the floor and flattens.
  sit: number
  breathing: { period: number; amount: number; sleepPeriod: number; sleepAmount: number }
  // While walking, Kopo slides along in little hops.
  walk: { hopsPerSecond: number; hop: number }
  eyes: {
    // From the centre of the blob, in radii.
    spacing: number
    y: number
    width: number
    height: number
    look: { x: number; y: number }
    // How fast the eyes follow the body (higher is stiffer).
    follow: number
  }
  blink: { every: number; duration: number }
  colors: {
    body: string
    outline: string
    eye: string
    sleepMark: string
    heart: string
  }
}

export const liquidSkinConfig: LiquidSkinConfig = {
  id: 'kopo.liquid',
  size: { width: 80, height: 76 },
  blob: {
    count: 32,
    radius: 36,
    shape: 100,
    surface: 400,
    pressure: 5000,
    damping: 5,
    weight: 250,
    heldWeight: 1400,
    inertia: 0.35,
    maxAcceleration: 60000,
    grip: 1600,
    gripWidth: 1.3,
    floorFriction: 4,
    maxStretch: 1.1,
  },
  sit: 0.92,
  breathing: { period: 3.6, amount: 0.02, sleepPeriod: 5.5, sleepAmount: 0.04 },
  walk: { hopsPerSecond: 2.2, hop: 0.07 },
  eyes: { spacing: 0.3, y: -0.12, width: 8.5, height: 12.5, look: { x: 4, y: 3 }, follow: 14 },
  blink: { every: 4.2, duration: 0.15 },
  colors: {
    body: '#ffffff',
    outline: 'rgba(40, 52, 64, 0.35)',
    eye: '#111417',
    sleepMark: 'rgba(130, 145, 160, 0.95)',
    heart: '#ff7d99',
  },
}
