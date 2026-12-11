// Hit regions are the visible shapes of the companion window, in window coordinates.
// Everything outside them lets clicks through to the apps below.

export type HitRegion =
  | { kind: 'circle'; x: number; y: number; radius: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number }

export function isInsideRegion(region: HitRegion, px: number, py: number): boolean {
  if (region.kind === 'circle') {
    const dx = px - region.x
    const dy = py - region.y
    return dx * dx + dy * dy <= region.radius * region.radius
  }
  return (
    px >= region.x &&
    px <= region.x + region.width &&
    py >= region.y &&
    py <= region.y + region.height
  )
}

export function hitTest(regions: readonly HitRegion[], px: number, py: number): boolean {
  return regions.some((region) => isInsideRegion(region, px, py))
}
