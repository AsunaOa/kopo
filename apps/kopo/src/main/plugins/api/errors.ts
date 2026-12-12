// Errors a call handler throws to answer with a given code. Anything else a
// handler throws becomes "failed", without its message (it may hold paths).

import type { KopoErrorCode } from '@kopo/plugin-api/api'

export class ApiError extends Error {
  constructor(
    readonly code: KopoErrorCode,
    message: string,
  ) {
    super(message)
  }
}

export function invalid(message: string): ApiError {
  return new ApiError('invalid', message)
}
