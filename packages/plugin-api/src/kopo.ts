// Kopo's state as plugins and skins see it. No DOM types here, so the main
// process can use these too.

// What Kopo is doing. `typing`, `surprised` and `petted` are short reactions
// to the user. More modes will be added; a skin should draw an unknown mode
// like `idle`.
export type KopoMode =
  'idle' | 'walk' | 'sleep' | 'fall' | 'drag' | 'typing' | 'surprised' | 'petted'

export type KopoExpression = 'neutral' | 'happy' | 'surprised' | 'sleepy' | 'focused'
