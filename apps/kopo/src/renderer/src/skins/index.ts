// Skins that ship with Kopo. Each call makes a new skin object, since a skin
// may keep state for the Kopo it draws.

import type { Skin } from '@kopo/plugin-api'
import { createDefaultSkin } from './default'
import { createLiquidSkin } from './liquid'
import { createPixelSkin } from './pixel'

export const builtInSkins = {
  'kopo.default': createDefaultSkin,
  'kopo.liquid': createLiquidSkin,
  'kopo.pixel': createPixelSkin,
} satisfies Record<string, () => Skin>

export type BuiltInSkinId = keyof typeof builtInSkins

// The skin the companion draws until the Hub lets the user pick one (step 4.1).
export const companionSkin: BuiltInSkinId = 'kopo.pixel'
