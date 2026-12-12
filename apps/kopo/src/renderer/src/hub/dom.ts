// A tiny helper to build elements. Text is always set as text, never as HTML.

type Child = Node | string | undefined | false

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue
    if (name === 'class') el.className = value
    else el.setAttribute(name, value)
  }
  for (const child of children) {
    if (child === undefined || child === false) continue
    el.append(child)
  }
  return el
}

let nextId = 0
export const uniqueId = (prefix: string): string => `${prefix}-${++nextId}`
