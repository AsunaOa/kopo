// Timer: the panel, a small kitchen timer. Before a timer starts, + and -
// turn each digit; play starts it. While it runs the digits count down and
// play becomes pause. Stop ends it. The timer is kept in storage, where the
// main script watches it and says when it is done.

import { digitsOf, parseState, pause, remaining, resume, start, stepDigit } from './src/timer.js'
import { pick } from './src/strings.js'
import { digitPixels, digitRows } from './src/pixel-digits.js'

const key = 'timer'
// CSS pixels per pixel of the digits.
const dot = 6

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id))
const timer = byId('timer')
const dial = byId('dial')
const play = byId('play')
const stop = byId('stop')

let language = await kopo.locale.get()
/** @type {import('./src/timer.js').TimerState} */
let state = parseState(await kopo.storage.get(key))
// The time set with + and -, used when no timer runs.
let draft = Number(await kopo.settings.get('minutes')) * 60_000

/** @param {string} name */
const t = (name) => pick(language, name)

/**
 * Draws `text` in pixel digits on a canvas, crisp at any screen scale.
 * @param {HTMLCanvasElement} canvas
 * @param {string} text
 */
function paint(canvas, text) {
  if (canvas.dataset['text'] === text) return
  canvas.dataset['text'] = text
  const { width, pixels } = digitPixels(text)
  const ratio = window.devicePixelRatio || 1
  const size = Math.max(1, Math.round(dot * ratio))
  canvas.width = width * size
  canvas.height = digitRows * size
  canvas.style.width = `${canvas.width / ratio}px`
  canvas.style.height = `${canvas.height / ratio}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#2a2140'
  for (const [x, y] of pixels) ctx.fillRect(x * size, y * size, size, size)
}

/** @type {HTMLCanvasElement[]} */
const digits = []
/** @type {HTMLButtonElement[]} */
const steps = []

/**
 * @param {string} label
 * @param {'more' | 'less'} kind
 * @param {number} index
 */
function stepButton(label, kind, index) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `step ${kind}`
  button.dataset['label'] = label
  button.addEventListener('click', () => {
    draft = stepDigit(draft, index, kind === 'more' ? 1 : -1)
    draw()
  })
  steps.push(button)
  return button
}

for (let index = 0; index < 4; index++) {
  if (index === 2) {
    const colon = document.createElement('canvas')
    colon.className = 'digit'
    paint(colon, ':')
    dial.append(colon)
  }
  const wheel = document.createElement('div')
  wheel.className = 'wheel'
  const digit = document.createElement('canvas')
  digit.className = 'digit'
  digits.push(digit)
  wheel.append(stepButton('more', 'more', index), digit, stepButton('less', 'less', index))
  dial.append(wheel)
}

function writeLabels() {
  document.documentElement.lang = language
  const names = t('digits').split(', ')
  steps.forEach((button, i) => {
    const name = names[Math.floor(i / 2)] ?? ''
    button.setAttribute('aria-label', `${t(button.dataset['label'] ?? '')} (${name})`)
  })
  stop.setAttribute('aria-label', t('stop'))
}

function draw() {
  const now = Date.now()
  const shown = state ? remaining(state, now) : draft
  digitsOf(shown).forEach((value, index) => {
    const canvas = digits[index]
    if (canvas) paint(canvas, String(value))
  })
  dial.setAttribute(
    'aria-label',
    `${digitsOf(shown).slice(0, 2).join('')}:${digitsOf(shown).slice(2).join('')}`,
  )
  timer.classList.toggle('running', state?.status === 'running')
  timer.classList.toggle('paused', state?.status === 'paused')
  play.setAttribute(
    'aria-label',
    state?.status === 'running'
      ? t('pause')
      : state?.status === 'paused'
        ? t('resume')
        : t('start'),
  )
}

/** @param {import('./src/timer.js').TimerState} next */
async function save(next) {
  state = next
  if (next) await kopo.storage.set(key, next)
  else await kopo.storage.remove(key)
  draw()
}

play.addEventListener('click', async () => {
  const latest = parseState(await kopo.storage.get(key))
  const now = Date.now()
  if (latest?.status === 'running') await save(pause(latest, now))
  else if (latest?.status === 'paused') await save(resume(latest, now))
  else if (draft > 0) await save(start(draft, now))
})
stop.addEventListener('click', () => void save(null))

kopo.locale.onChange((tag) => {
  language = tag
  writeLabels()
  draw()
})

writeLabels()
draw()
play.focus()

// The clock ticks here; the stored timer is read again every second, since
// the main script clears it when it is done.
setInterval(draw, 250)
setInterval(async () => {
  state = parseState(await kopo.storage.get(key))
  draw()
}, 1000)
