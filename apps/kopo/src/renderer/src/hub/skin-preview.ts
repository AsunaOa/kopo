// Small live drawings of the built-in skins for the Hub. One animation loop
// for all of them; each preview has its own skin object.

import type { Skin } from '@kopo/plugin-api'
import type { SkinSetting } from '../../../shared/settings'
import { advanceAnimator, createAnimator, frameOf, type AnimatorState } from '../animation/animator'
import { builtInSkins } from '../skins'
import { createStage, type Stage } from '../stage'

interface Preview {
  stage: Stage
  skin: Skin
  animator: AnimatorState
  width: number
  height: number
  scale: number
  // Set once it is on the page; it is dropped when it leaves.
  shown: boolean
}

const previews = new Set<Preview>()
let last = 0
let running = false

function frame(now: number): void {
  if (previews.size === 0) {
    running = false
    return
  }
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  for (const preview of previews) {
    if (!preview.stage.canvas.isConnected) {
      if (preview.shown) previews.delete(preview)
      continue
    }
    preview.shown = true
    preview.animator = advanceAnimator(preview.animator, dt)
    preview.stage.clear()
    preview.stage.draw(
      preview.skin,
      frameOf(preview.animator),
      preview.width / 2,
      preview.height - 6,
      preview.scale,
    )
  }
}

// A canvas showing `id` standing and breathing. It stops being drawn once it
// leaves the page.
export function skinPreview(id: SkinSetting, width: number, height: number): HTMLCanvasElement {
  const stage = createStage()
  stage.resize(width, height)
  const skin = builtInSkins[id]()
  // Fit the skin in the box, never larger than its real size.
  const scale = Math.min(1, (width - 8) / skin.size.width, (height - 10) / skin.size.height)
  previews.add({
    stage,
    skin,
    animator: createAnimator('idle', 1),
    width,
    height,
    scale,
    shown: false,
  })
  stage.canvas.setAttribute('aria-hidden', 'true')
  if (!running) {
    running = true
    last = performance.now()
    requestAnimationFrame(frame)
  }
  return stage.canvas
}
