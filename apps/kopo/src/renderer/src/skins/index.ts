// Skins that ship with Kopo. Each call makes a new skin object, since a skin
// may keep state for the Kopo it draws.

import type { Skin } from '@kopo/plugin-api'
import type { SkinSetting } from '../../../shared/settings'
import { createDefaultSkin } from './default'
import { createLiquidSkin } from './liquid'
import { createPixelSkin } from './pixel'

// The ids must match `skinIds` in shared/settings.
export const builtInSkins = {
  'kopo.default': createDefaultSkin,
  'kopo.liquid': createLiquidSkin,
  'kopo.pixel': createPixelSkin,
} satisfies Record<SkinSetting, () => Skin>

export type BuiltInSkinId = keyof typeof builtInSkins
