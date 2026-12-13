// The manifest validator and its types, without the skin and window types.
// The main process imports this entry: it has no DOM types to check
// `CanvasRenderingContext2D` against.
export type * from './types'
export { apiVersion } from '../version'
export {
  describeIssue,
  manifestIssueCodes,
  type ManifestIssue,
  type ManifestIssueCode,
} from './issues'
export {
  parseManifest,
  validateManifest,
  type ManifestResult,
  type ValidateOptions,
} from './validate'
export { checkApiRange, type ApiRangeCheck } from './range'
export { reservedPermissions, simplePermissions } from './permissions'
export { toolLimits } from './tools'
