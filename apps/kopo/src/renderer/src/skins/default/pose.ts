// How the default skin's body moves for a frame: breathing, squash, walking
// steps, lean and the sway of the sprout. Pure numbers, no drawing.

import type { SkinFrame } from '@kopo/plugin-api'
import type { DefaultSkinConfig } from './config'

export interface BodyPose {
  scaleX: number
  scaleY: number
  // Rotation around the bottom of the body, in radians.
  lean: number
  // How far the body is raised by the walking bounce.
  bob: number
  leftFootLift: number
  rightFootLift: number
  // Feet hang down and the shadow goes away while Kopo is off the floor.
  grounded: boolean
  sproutAngle: number
  // 0 when the eyes are open, 1 when closed.
  blink: number
}

// Modes it does not know are drawn like idle.
export function bodyPose(frame: SkinFrame, config: DefaultSkinConfig, blink: number): BodyPose {
  const { time, mode, facing, squash } = frame
  const asleep = mode === 'sleep'
  const grounded = mode !== 'fall' && mode !== 'drag'

  const period = asleep ? config.breathing.sleepPeriod : config.breathing.period
  const amount = asleep ? config.breathing.sleepAmount : config.breathing.amount
  const breath = Math.sin((time * Math.PI * 2) / period) * amount

  let bob = 0
  let leftFootLift = 0
  let rightFootLift = 0
  let lean = 0
  if (mode === 'walk') {
    const phase = time * config.walk.stepsPerSecond * Math.PI
    const swing = Math.sin(phase)
    bob = Math.abs(swing) * config.walk.bob
    leftFootLift = Math.max(0, swing) * config.walk.footLift
    rightFootLift = Math.max(0, -swing) * config.walk.footLift
    lean = facing * config.walk.lean
  }
  if (mode === 'petted') {
    // A happy little wiggle.
    lean = Math.sin(time * 14) * 0.07
  }
  // Leaning in to listen.
  lean += (frame.lean ?? 0) * 0.2
  if (!grounded) {
    // Little paddling feet in the air.
    const paddle = Math.sin(time * 9)
    leftFootLift = -2 + paddle * 1.5
    rightFootLift = -2 - paddle * 1.5
  }

  let sproutAngle = Math.sin(time * 1.7) * 0.1
  if (mode === 'walk') sproutAngle -= facing * 0.18
  if (mode === 'drag') sproutAngle += Math.sin(time * 7) * 0.25
  if (mode === 'petted') sproutAngle += Math.sin(time * 14) * 0.15
  if (mode === 'fall') sproutAngle *= 0.3
  if (asleep) sproutAngle = 0.5 + Math.sin(time * 0.8) * 0.05
  // The sprout lags behind squash and stretch, like a spring of its own.
  sproutAngle += squash * 0.6

  return {
    scaleX: (1 + squash) * (1 - breath * 0.5),
    scaleY: (1 - squash) * (1 + breath),
    lean,
    bob,
    leftFootLift,
    rightFootLift,
    grounded,
    sproutAngle,
    blink: asleep ? 1 : blink,
  }
}
