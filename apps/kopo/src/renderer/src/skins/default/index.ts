// The default skin: a soft round creature with a sprout on its head.
// It only knows the public Skin interface: nothing about Electron or the engine.

import type { Skin } from '@kopo/plugin-api'
import { blinkClosure } from '../common/blink'
import { drawHearts } from '../common/hearts'
import { drawSleepMarks } from '../common/sleep-marks'
import { drawBody, drawFeet, drawShadow, drawSprout } from './body'
import { defaultSkinConfig, type DefaultSkinConfig } from './config'
import { drawFace } from './face'
import { bodyPose } from './pose'

export { defaultSkinConfig, type DefaultSkinConfig } from './config'

export function createDefaultSkin(config: DefaultSkinConfig = defaultSkinConfig): Skin {
  const { body } = config
  return {
    id: config.id,
    size: config.size,
    draw(ctx, frame) {
      const blink = blinkClosure(frame.time, config.blink.every, config.blink.duration)
      const pose = bodyPose(frame, config, blink)

      drawShadow(ctx, config, pose)
      drawFeet(ctx, config, pose)

      // Squash, breathing and lean all pivot on the bottom of the body, so
      // Kopo stays planted on its feet.
      ctx.save()
      ctx.translate(0, -body.lift - pose.bob)
      ctx.rotate(pose.lean)
      ctx.scale(pose.scaleX, pose.scaleY)
      ctx.translate(0, -body.height / 2)

      ctx.save()
      ctx.translate(frame.gaze.x * 1.5, -body.height / 2 + 1)
      drawSprout(ctx, config, pose)
      ctx.restore()

      drawBody(ctx, config)
      drawFace(ctx, config, frame, pose.blink)

      if (frame.mode === 'sleep') {
        ctx.translate(body.width * 0.3, -body.height * 0.45)
        drawSleepMarks(ctx, config.colors.sleepMark, frame.time)
      } else if (frame.mode === 'petted') {
        ctx.translate(0, -body.height * 0.5)
        drawHearts(ctx, config.colors.heart, frame.time)
      }
      ctx.restore()
    },
  }
}
