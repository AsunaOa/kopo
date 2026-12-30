// The liquid skin: a soft white drop with two black eyes. It splashes when it
// lands, hangs and swings when carried, and pulls itself back together.
// Each instance runs its own little simulation, so it keeps state between
// frames; it still only knows the public Skin interface.

import type { Skin, SkinFrame } from '@kopo/plugin-api'
import type { Vec } from '../../../../shared/geometry'
import { blinkClosure } from '../common/blink'
import { drawHearts } from '../common/hearts'
import { drawSleepMarks } from '../common/sleep-marks'
import { bounds, createBlob, stepBlob, type Blob, type BlobInput } from './blob'
import { liquidSkinConfig, type LiquidSkinConfig } from './config'
import { drawLiquidBody, drawLiquidEyes } from './draw'

export { liquidSkinConfig, type LiquidSkinConfig } from './config'

// Frames further apart than this (a hidden window) do not count as acceleration.
const longestGap = 0.1

export function createLiquidSkin(config: LiquidSkinConfig = liquidSkinConfig): Skin {
  const radius = config.blob.radius
  const restWidth = radius * 2
  const restHeight = radius * 2 * config.sit

  let blob: Blob | undefined
  let lastTime = 0
  let lastMotion: Vec = { x: 0, y: 0 }
  // The eyes trail a little behind the body, like things floating in it.
  let eyes: Vec | undefined

  function blobInput(frame: SkinFrame, acceleration: Vec): BlobInput {
    const { mode, time, squash, facing } = frame
    const asleep = mode === 'sleep'
    const period = asleep ? config.breathing.sleepPeriod : config.breathing.period
    const amount = asleep ? config.breathing.sleepAmount : config.breathing.amount
    const breath = Math.sin((time * Math.PI * 2) / period) * amount
    let hop = 0
    let lean = 0
    if (mode === 'walk') {
      hop = Math.sin(time * config.walk.hopsPerSecond * Math.PI * 2) * config.walk.hop
      lean = facing * 0.12
    }
    if (mode === 'petted') lean = Math.sin(time * 14) * 0.14
    lean += (frame.lean ?? 0) * 0.32
    const scale = {
      x: (1 + squash) * (1 - breath * 0.5) * (1 - hop * 0.5),
      y: (1 - squash) * (1 + breath) * (1 + hop),
    }
    return {
      centre: { x: 0, y: -radius * config.sit * scale.y },
      scale,
      lean,
      acceleration,
      grounded: mode !== 'fall' && mode !== 'drag',
      held: mode === 'drag',
    }
  }

  return {
    id: config.id,
    size: config.size,
    draw(ctx, frame) {
      const dt = frame.time - lastTime
      const fresh = dt > 0 && dt < longestGap
      const acceleration = fresh
        ? { x: (frame.motion.x - lastMotion.x) / dt, y: (frame.motion.y - lastMotion.y) / dt }
        : { x: 0, y: 0 }
      lastTime = frame.time
      lastMotion = frame.motion

      const input = blobInput(frame, acceleration)
      blob = blob
        ? stepBlob(blob, input, fresh ? dt : 0, config.blob)
        : createBlob(input, config.blob)
      const box = bounds(blob.points)

      drawLiquidBody(ctx, config, blob.points)

      // Eyes sit a little above the middle of the blob and lag behind it.
      const width = box.right - box.left
      const height = box.bottom - box.top
      const target = {
        x: (box.left + box.right) / 2,
        y: (box.top + box.bottom) / 2 + config.eyes.y * height,
      }
      const follow = fresh ? 1 - Math.exp(-config.eyes.follow * dt) : 1
      eyes = eyes
        ? { x: eyes.x + (target.x - eyes.x) * follow, y: eyes.y + (target.y - eyes.y) * follow }
        : target
      drawLiquidEyes(ctx, config, {
        centre: eyes,
        stretch: {
          x: Math.min(1.3, Math.max(0.75, width / restWidth)),
          y: Math.min(1.3, Math.max(0.75, height / restHeight)),
        },
        gaze: frame.gaze,
        expression: frame.expression,
        mouth: frame.mouth,
        blink:
          frame.mode === 'sleep'
            ? 1
            : blinkClosure(frame.time, config.blink.every, config.blink.duration),
      })

      if (frame.mode === 'sleep') {
        ctx.save()
        ctx.translate(box.left + width * 0.8, box.top + 4)
        drawSleepMarks(ctx, config.colors.sleepMark, frame.time)
        ctx.restore()
      } else if (frame.mode === 'petted') {
        ctx.save()
        ctx.translate((box.left + box.right) / 2, box.top)
        drawHearts(ctx, config.colors.heart, frame.time)
        ctx.restore()
      }
    },
  }
}
