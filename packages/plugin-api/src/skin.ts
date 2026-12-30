// Skins draw Kopo. The core decides what Kopo does; a skin only decides how it
// looks. The default skin uses this same interface, so a skin plugin can
// replace it completely.

import type { KopoExpression, KopoMode } from './kopo'

export type { KopoExpression, KopoMode }

export interface SkinFrame {
  mode: KopoMode
  // -1 when Kopo faces left, 1 when it faces right.
  facing: -1 | 1
  // Where Kopo looks: a vector of length 0 (straight ahead) to 1 (as far as it
  // can look). x grows to the right, y grows downwards.
  gaze: { x: number; y: number }
  expression: KopoExpression
  // How far the mouth is open while Kopo talks, 0 (closed) to 1. Undefined
  // when it does not talk: draw the mouth of the expression. A skin without
  // a mouth may ignore it.
  mouth?: number
  // Kopo leans in to listen: -1 (all the way to the left) to 1 (to the
  // right), its feet staying where they are. 0 or undefined is upright.
  lean?: number
  // Spring-driven squash and stretch, roughly -0.3 (tall and thin) to 0.3
  // (short and wide). 0 is the rest shape.
  squash: number
  // Kopo's velocity on screen in CSS pixels per second, smoothed. y grows
  // downwards. The drawing itself does not move when Kopo does (the window
  // does), so a skin with inertia (hair, liquid, cloth) reads it from here;
  // how it changes from one frame to the next is the acceleration.
  motion: { x: number; y: number }
  // Seconds since the skin started drawing. Use it for breathing, blinking,
  // walking steps and anything else that loops.
  time: number
}

export interface Skin {
  id: string
  // Kopo's box in CSS pixels. The core uses it for walking, collisions and
  // hit testing, so keep the visible body inside it.
  size: { width: number; height: number }
  // Called every animation frame. The context is translated so that (0, 0) is
  // the bottom centre of Kopo's box (where its feet touch the floor), y grows
  // downwards, and it is already cleared and scaled for the screen density.
  // A skin may keep state between calls (a simulation, say): each Kopo on
  // screen gets its own skin object.
  draw(ctx: CanvasRenderingContext2D, frame: SkinFrame): void
}
