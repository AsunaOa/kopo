import type { Session, WebContents } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { guardMicrophone, isMicrophoneRequest } from './microphone'

describe('the microphone', () => {
  it('is all a page can ask for', () => {
    expect(isMicrophoneRequest('media', ['audio'])).toBe(true)
    expect(isMicrophoneRequest('media', ['audio', 'video'])).toBe(false)
    expect(isMicrophoneRequest('media', ['video'])).toBe(false)
    expect(isMicrophoneRequest('media', [])).toBe(false)
    expect(isMicrophoneRequest('media', undefined)).toBe(false)
    expect(isMicrophoneRequest('geolocation', ['audio'])).toBe(false)
    expect(isMicrophoneRequest('display-capture', undefined)).toBe(false)
  })

  it('is for the chat page, while listening is on', () => {
    const chat = {} as WebContents
    const other = {} as WebContents
    let on = true
    type Request = NonNullable<Parameters<Session['setPermissionRequestHandler']>[0]>
    type Check = NonNullable<Parameters<Session['setPermissionCheckHandler']>[0]>
    const handlers = {} as { request: Request; check: Check }
    const ses = {
      setPermissionRequestHandler: (handler: Request) => (handlers.request = handler),
      setPermissionCheckHandler: (handler: Check) => (handlers.check = handler),
    } as unknown as Session
    guardMicrophone(ses, (contents) => on && contents === chat)

    const ask = (contents: WebContents, isMainFrame = true) => {
      const callback = vi.fn()
      const details = { isMainFrame, requestingUrl: '', mediaTypes: ['audio' as const] }
      handlers.request(contents, 'media', callback, details)
      return callback.mock.calls[0]?.[0] as boolean
    }
    const details = { isMainFrame: true, mediaType: 'audio' as const }
    expect(ask(chat)).toBe(true)
    expect(ask(chat, false)).toBe(false)
    expect(ask(other)).toBe(false)
    expect(handlers.check(chat, 'media', '', details)).toBe(true)
    expect(handlers.check(other, 'media', '', details)).toBe(false)
    expect(handlers.check(null, 'media', '', details)).toBe(false)
    on = false
    expect(ask(chat)).toBe(false)
    expect(handlers.check(chat, 'media', '', details)).toBe(false)
  })
})
