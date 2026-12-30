// The microphone is for the chat page alone, and only while the user lets
// Kopo listen. Kopo's own windows share one session, which now says no to
// everything else a page can ask for (camera, screen, location...).

import type { Session, WebContents } from 'electron'

// Sound only: a request that also wants the camera is refused as a whole.
export function isMicrophoneRequest(
  permission: string,
  mediaTypes: readonly string[] | undefined,
): boolean {
  return permission === 'media' && mediaTypes?.length === 1 && mediaTypes[0] === 'audio'
}

// `mayListen` is asked each time, so turning listening off applies at once.
export function guardMicrophone(ses: Session, mayListen: (contents: WebContents) => boolean): void {
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    const types = 'mediaTypes' in details ? details.mediaTypes : undefined
    callback(details.isMainFrame && isMicrophoneRequest(permission, types) && mayListen(contents))
  })
  ses.setPermissionCheckHandler(
    (contents, permission, _origin, details) =>
      contents !== null &&
      isMicrophoneRequest(permission, details.mediaType ? [details.mediaType] : undefined) &&
      mayListen(contents),
  )
}
