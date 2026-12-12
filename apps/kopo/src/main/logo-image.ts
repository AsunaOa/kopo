// The logo as an Electron image, with a version for each common screen scale
// so Windows does not have to resize it.

import { nativeImage, type NativeImage } from 'electron'
import { logoBitmap } from './logo'

const scaleFactors = [1, 1.25, 1.5, 2]

// `base` is the size at 100% scale: 16 for the tray, 32 for a window.
export function logoImage(base: number): NativeImage {
  const image = nativeImage.createEmpty()
  for (const scaleFactor of scaleFactors) {
    const size = Math.round(base * scaleFactor)
    image.addRepresentation({ buffer: logoBitmap(size), width: size, height: size, scaleFactor })
  }
  return image
}
