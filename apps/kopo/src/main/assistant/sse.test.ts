import { describe, expect, it } from 'vitest'
import { createSseParser } from './sse'

describe('server-sent events', () => {
  it('reads events and data lines', () => {
    const parser = createSseParser()
    expect(parser.push('event: ping\ndata: {"a":1}\n\ndata: two\ndata: lines\n\n')).toEqual([
      { event: 'ping', data: '{"a":1}' },
      { event: '', data: 'two\nlines' },
    ])
  })

  it('keeps a cut line or event for the next chunk', () => {
    const parser = createSseParser()
    expect(parser.push('data: hel')).toEqual([])
    expect(parser.push('lo\n')).toEqual([])
    expect(parser.push('\n')).toEqual([{ event: '', data: 'hello' }])
  })

  it('handles \\r\\n, even split between chunks', () => {
    const parser = createSseParser()
    expect(parser.push('data: a\r')).toEqual([])
    expect(parser.push('\n\r\n')).toEqual([{ event: '', data: 'a' }])
  })

  it('skips comments and events without data', () => {
    const parser = createSseParser()
    expect(parser.push(': keep-alive\n\nevent: nothing\n\n')).toEqual([])
  })

  it('gives the last event when the stream ends without a blank line', () => {
    const parser = createSseParser()
    parser.push('data: [DONE]')
    expect(parser.end()).toEqual([{ event: '', data: '[DONE]' }])
  })
})
