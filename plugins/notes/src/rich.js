// Rich text for notes: what formatting a note may keep. A note is stored as
// HTML; before it is shown again, it is rebuilt keeping only these tags and
// these styles, so a damaged or edited storage file cannot put anything else
// in the page. `cleanStyle` and `tagFor` are pure; `cleanInto` walks a DOM.

// Tag in the note -> tag kept. Anything else keeps its text only.
/** @type {Record<string, string>} */
const tags = {
  b: 'b',
  strong: 'b',
  i: 'i',
  em: 'i',
  u: 'u',
  s: 's',
  strike: 's',
  mark: 'mark',
  span: 'span',
  font: 'span',
  div: 'div',
  p: 'div',
  br: 'br',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
}

const dropped = new Set(['script', 'style', 'template', 'noscript', 'iframe', 'object', 'svg'])

/** @param {string} name */
export function tagFor(name) {
  return tags[name.toLowerCase()]
}

const color = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.\s,%]+\)|[a-z]{3,20})$/i
const sizes = new Set(['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large'])

/** @type {Record<string, (value: string) => boolean>} */
const styles = {
  color: (value) => color.test(value),
  'background-color': (value) => color.test(value),
  'font-size': (value) => sizes.has(value) || /^\d{1,2}(\.\d+)?(px|em|rem)$/.test(value),
  'font-weight': (value) => /^(bold|normal|[1-9]00)$/.test(value),
  'font-style': (value) => value === 'italic' || value === 'normal',
  'text-decoration': (value) =>
    /^(underline|line-through|none)( (underline|line-through))*$/.test(value),
  'text-decoration-line': (value) =>
    /^(underline|line-through|none)( (underline|line-through))*$/.test(value),
}

/**
 * The style attribute with only the properties and values notes may use, or
 * "" when none is left.
 * @param {string} text
 */
export function cleanStyle(text) {
  const kept = []
  for (const part of text.split(';')) {
    const colon = part.indexOf(':')
    if (colon < 0) continue
    const name = part.slice(0, colon).trim().toLowerCase()
    const value = part
      .slice(colon + 1)
      .trim()
      .toLowerCase()
    const check = styles[name]
    if (check && value.length <= 40 && check(value)) kept.push(`${name}: ${value}`)
  }
  return kept.join('; ')
}

// <font color> and <font size> as styles (what execCommand may leave).
/** @type {Record<string, string>} */
const fontSizes = {
  1: 'x-small',
  2: 'small',
  3: 'medium',
  4: 'large',
  5: 'x-large',
  6: 'xx-large',
  7: 'xx-large',
}

/**
 * Copies the children of `from` into `to`, keeping only allowed tags and
 * styles. Text is copied as text, never as HTML.
 * @param {Node} from
 * @param {Node} to
 * @param {Document} doc
 */
export function cleanInto(from, to, doc) {
  for (const node of from.childNodes) {
    if (node.nodeType === 3) {
      to.appendChild(doc.createTextNode(node.textContent ?? ''))
      continue
    }
    if (node.nodeType !== 1) continue
    const element = /** @type {Element} */ (node)
    const tag = tagFor(element.tagName)
    // Their content is not text to read.
    if (dropped.has(element.tagName.toLowerCase())) continue
    if (!tag) {
      cleanInto(element, to, doc)
      continue
    }
    const copy = doc.createElement(tag)
    let style = element.getAttribute('style') ?? ''
    if (element.tagName.toLowerCase() === 'font') {
      const fontColor = element.getAttribute('color')
      const size = fontSizes[element.getAttribute('size') ?? '']
      if (fontColor) style += `;color: ${fontColor}`
      if (size) style += `;font-size: ${size}`
    }
    const clean = cleanStyle(style)
    if (clean) copy.setAttribute('style', clean)
    cleanInto(element, copy, doc)
    to.appendChild(copy)
  }
}
