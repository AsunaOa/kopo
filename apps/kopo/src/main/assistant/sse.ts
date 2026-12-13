// Server-sent events, as every provider streams its replies. Text arrives in
// chunks that can cut a line or an event anywhere; the parser keeps what is
// left over until the next chunk. Pure.

export interface SseEvent {
  // The "event:" field, empty when there is none.
  event: string
  // The "data:" lines, joined with newlines.
  data: string
}

export interface SseParser {
  // Feeds more text; returns the events it completed.
  push(chunk: string): SseEvent[]
  // The stream ended: returns an event left without its blank line, if any.
  end(): SseEvent[]
}

export function createSseParser(): SseParser {
  let buffer = ''
  let event = ''
  let data: string[] = []
  let hasData = false

  function dispatch(out: SseEvent[]): void {
    if (hasData) out.push({ event, data: data.join('\n') })
    event = ''
    data = []
    hasData = false
  }

  function line(text: string, out: SseEvent[]): void {
    if (text === '') return dispatch(out)
    if (text.startsWith(':')) return
    const colon = text.indexOf(':')
    const field = colon === -1 ? text : text.slice(0, colon)
    let value = colon === -1 ? '' : text.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value
    else if (field === 'data') {
      data.push(value)
      hasData = true
    }
  }

  return {
    push(chunk) {
      buffer += chunk
      const out: SseEvent[] = []
      // A "\r" at the very end may be the first half of "\r\n": keep it.
      let start = 0
      for (let i = 0; i < buffer.length; i++) {
        const char = buffer[i]
        if (char !== '\n' && char !== '\r') continue
        if (char === '\r' && i === buffer.length - 1) break
        line(buffer.slice(start, i), out)
        if (char === '\r' && buffer[i + 1] === '\n') i++
        start = i + 1
      }
      buffer = buffer.slice(start)
      return out
    },
    end() {
      const out: SseEvent[] = []
      if (buffer) line(buffer.replace(/\r$/, ''), out)
      buffer = ''
      dispatch(out)
      return out
    },
  }
}
