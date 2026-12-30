// The chat with Kopo, inside its pixel bubble. It shows the state the main
// process sends, adds the reply's words as they come, and sends what the
// user types. The main process does everything else.

import type {
  AssistantError,
  ChatConfirm,
  ChatMessage,
  ChatState,
} from '../../../shared/assistant/chat'
import { maxUserMessage } from '../../../shared/assistant/chat'
import { createTranslator, type MessageKey, type Translate } from '../../../shared/i18n'
import { createVoice } from '../voice/voice'
import { createListening, type ListenProblem } from './listening'
import { renderText } from './pixel-text'

const bridge = window.kopoChat
const ink = '#2a2140'

let state: ChatState | undefined
let t: Translate = createTranslator('en')
// The reply as it grows, between two states.
let pending = ''
// Only used while the voice is on (state.voice). It says replies as they
// come, never messages that were already there.
const voice = createVoice('medium', (talking) => bridge.setTalking(talking))
// Kopo was cut off: words still on their way are not said.
let hushed = false

function hush(): void {
  hushed = true
  voice.stop()
}

// Why Kopo sent nothing after listening, shown until the next message.
let problem: ListenProblem | undefined
const listening = createListening({
  onStart() {
    problem = undefined
    // Talking cuts Kopo off.
    if (state?.replying) bridge.stop()
    hush()
  },
  onOpen: (open) => bridge.setListening(open),
  onRecording(wav) {
    hushed = false
    bridge.sendRecording(wav)
  },
  onProblem(next) {
    problem = next
    render()
  },
  onChange() {
    updateComposer()
    if (listening.active()) mic.focus()
    else input.focus()
  },
})

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const title = el('h1', 'title')
const fresh = el('button', 'icon-button new')
fresh.type = 'button'
const trash = el('button', 'icon-button delete')
trash.type = 'button'
// The user pressed the bin: the bubble asks before deleting.
let confirmingDelete = false
const log = el('div', 'log')
log.setAttribute('role', 'log')
const form = el('form', 'composer')
const input = el('textarea', 'input')
input.rows = 1
input.maxLength = maxUserMessage
const drop = el('button', 'icon-button drop')
drop.type = 'button'
const mic = el('button', 'icon-button mic')
mic.type = 'button'
const send = el('button', 'icon-button send')
send.type = 'submit'
form.append(input, drop, listening.meter, mic, send)
document.body.append(el('header', 'header'), log, form)
document.querySelector('header')?.append(title, trash, fresh)

// Width of the text inside a message, in CSS pixels.
function textWidth(kind: 'kopo' | 'user'): number {
  const full = log.clientWidth - 8
  return Math.max(80, kind === 'user' ? full * 0.82 - 16 : full - 16)
}

function message(kind: 'kopo' | 'user' | 'error', text: string, extra?: HTMLElement): HTMLElement {
  const box = el('div', `message ${kind}`)
  const who = el('span', 'sr-only', kind === 'user' ? `${t('chat.you')}: ` : 'Kopo: ')
  box.append(who, renderText(text, textWidth(kind === 'user' ? 'user' : 'kopo'), ink))
  if (extra) box.append(extra)
  return box
}

// Kopo is thinking, or the user's words are on their way to becoming text.
function dots(kind: 'kopo' | 'user'): HTMLElement {
  const box = el('div', `message ${kind} thinking`)
  box.append(el('span', 'dot'), el('span', 'dot'), el('span', 'dot'))
  box.append(el('span', 'sr-only', t(kind === 'kopo' ? 'chat.thinking' : 'chat.hearing')))
  return box
}

function settingsButton(): HTMLElement {
  const button = el('button', 'link', t('chat.settings'))
  button.type = 'button'
  button.addEventListener('click', () => bridge.openSettings())
  return button
}

function errorView(error: AssistantError, current: ChatState): HTMLElement {
  const text = t(`chat.error.${error.kind}` as MessageKey, {
    host: current.host,
    model: error.model ?? current.model,
  })
  const extra = el('div', 'error-extra')
  if (error.detail) extra.append(el('p', 'detail', error.detail))
  if (['noKey', 'invalidKey', 'model', 'quota', 'listenModel'].includes(error.kind)) {
    extra.append(settingsButton())
  }
  return message('error', text, extra)
}

// Something Kopo did with a tool: one small line, not a bubble of its own.
function actionView(item: ChatMessage): HTMLElement {
  const box = el('div', `action ${item.outcome ?? 'done'}`)
  box.append(el('span', 'mark'))
  const words = el('span', 'words')
  words.append(el('strong', '', item.text))
  const status = t(`chat.action.${item.outcome ?? 'done'}` as MessageKey)
  words.append(document.createTextNode(` · ${item.plugin ? `${item.plugin} · ` : ''}${status}`))
  box.append(words)
  return box
}

// Kopo asks before it changes something. Nothing is focused by default, so
// a key pressed while typing never says yes.
function confirmView(confirm: ChatConfirm): HTMLElement {
  const box = el('div', 'message confirm')
  box.setAttribute('role', 'group')
  box.append(renderText(t('chat.confirm.ask'), textWidth('kopo'), ink))
  const what = el('div', 'what')
  what.append(el('strong', '', confirm.title), el('span', 'plugin', ` · ${confirm.plugin}`))
  box.append(what)
  if (confirm.lines.length > 0) {
    const list = el('dl', 'values')
    for (const line of confirm.lines) list.append(el('dt', '', line.name), el('dd', '', line.value))
    box.append(list)
  }
  // Off each time: always allowing is a choice made on purpose.
  const always = el('label', 'always')
  const check = el('input')
  check.type = 'checkbox'
  always.append(check, document.createTextNode(` ${t('chat.confirm.always')}`))
  box.append(always)
  const buttons = el('div', 'answers')
  const yes = el('button', 'link yes', t('chat.confirm.yes'))
  const no = el('button', 'link', t('chat.confirm.no'))
  yes.type = 'button'
  no.type = 'button'
  yes.addEventListener('click', () => bridge.answer(confirm.id, check.checked ? 'always' : 'yes'))
  no.addEventListener('click', () => bridge.answer(confirm.id, 'no'))
  buttons.append(yes, no)
  box.append(buttons)
  box.setAttribute('aria-label', `${t('chat.confirm.ask')} ${confirm.title}`)
  return box
}

function deleteView(): HTMLElement {
  const box = el('div', 'message confirm')
  box.setAttribute('role', 'group')
  box.append(renderText(t('chat.delete.ask'), textWidth('kopo'), ink))
  const buttons = el('div', 'answers')
  const yes = el('button', 'link yes', t('chat.delete.yes'))
  const no = el('button', 'link', t('chat.confirm.no'))
  yes.type = 'button'
  no.type = 'button'
  yes.addEventListener('click', () => {
    confirmingDelete = false
    hush()
    bridge.deleteConversation()
    input.focus()
  })
  no.addEventListener('click', () => {
    confirmingDelete = false
    render()
  })
  buttons.append(yes, no)
  box.append(buttons)
  box.setAttribute('aria-label', t('chat.delete.ask'))
  return box
}

function messageView(item: ChatMessage): HTMLElement {
  if (item.role === 'action') return actionView(item)
  const text = item.cut ? `${item.text} ${t('chat.cut')}` : item.text
  return message(item.role === 'user' ? 'user' : 'kopo', text)
}

let pendingView: HTMLElement | undefined

function render(): void {
  if (!state) return
  const current = state
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40
  const views: HTMLElement[] = []
  if (current.messages.length === 0 && !current.setup) views.push(message('kopo', t('chat.empty')))
  views.push(...current.messages.map(messageView))
  if (current.setup) {
    views.push(message('error', t(`chat.setup.${current.setup}` as MessageKey), settingsButton()))
  }
  pendingView = undefined
  if (current.confirm) {
    views.push(confirmView(current.confirm))
  } else if (current.replying) {
    pendingView = pending ? message('kopo', pending) : dots('kopo')
    views.push(pendingView)
  }
  if (current.hearing) views.push(dots('user'))
  if (problem) views.push(message('error', t(`chat.listen.${problem}` as MessageKey)))
  if (current.error) views.push(errorView(current.error, current))
  if (current.messages.length === 0) confirmingDelete = false
  if (confirmingDelete) views.push(deleteView())
  log.replaceChildren(...views)
  if (stick || current.replying || current.hearing || problem) log.scrollTop = log.scrollHeight
  updateComposer()
}

// Only the reply is drawn again for each new piece of text, once a frame.
let frame = 0
function renderPending(): void {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (!state?.replying || state.confirm) return
    const next = message('kopo', pending)
    if (pendingView?.isConnected) pendingView.replaceWith(next)
    else log.append(next)
    pendingView = next
    log.scrollTop = log.scrollHeight
  })
}

// Kopo writes, or works out what it heard: the send button stops it.
function busy(): boolean {
  return state?.replying === true || state?.hearing === true
}

// Not while Kopo waits for a yes or a no: talking is not an answer.
function canTalk(): boolean {
  return (
    state?.listen === true && !state.setup && !state.confirm && !state.hearing && !confirmingDelete
  )
}

function updateComposer(): void {
  const active = listening.active()
  const blocked = state?.setup !== undefined
  form.classList.toggle('listening', active)
  input.disabled = blocked
  send.classList.toggle('stop', busy() && !active)
  const label = busy() && !active ? t('chat.stop') : t('chat.send')
  send.setAttribute('aria-label', label)
  send.title = label
  send.disabled = !active && !busy() && (blocked || input.value.trim() === '')
  mic.hidden = !state?.listen
  mic.disabled = !active && !canTalk()
  mic.setAttribute('aria-pressed', String(active))
  trash.disabled = (state?.messages.length ?? 0) === 0
}

function applyTexts(): void {
  // The name in the pixel font, like the messages.
  title.replaceChildren(renderText(t('chat.title'), 200, ink))
  fresh.setAttribute('aria-label', t('chat.new'))
  fresh.title = t('chat.new')
  trash.setAttribute('aria-label', t('chat.delete'))
  trash.title = t('chat.delete')
  mic.setAttribute('aria-label', t('chat.listen'))
  mic.title = t('chat.listen.hint')
  drop.setAttribute('aria-label', t('chat.listen.cancel'))
  drop.title = t('chat.listen.cancel')
  listening.meter.setAttribute('aria-label', t('chat.listening'))
  input.placeholder = t('chat.placeholder')
  input.setAttribute('aria-label', t('chat.placeholder'))
  log.setAttribute('aria-label', t('chat.log'))
}

function grow(): void {
  input.style.height = 'auto'
  input.style.height = `${Math.min(input.scrollHeight, 96)}px`
}

function submit(): void {
  if (listening.active()) {
    listening.press()
    return
  }
  if (busy()) {
    hush()
    bridge.stop()
    return
  }
  const text = input.value.trim()
  if (!text || state?.setup) return
  // A new message cuts Kopo off.
  voice.stop()
  hushed = false
  problem = undefined
  bridge.send(text)
  input.value = ''
  grow()
  updateComposer()
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  submit()
})
input.addEventListener('keydown', (event) => {
  // Enter sends, Shift+Enter makes a new line.
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    if (!busy()) submit()
  }
})
input.addEventListener('input', () => {
  grow()
  updateComposer()
})
// Hold the button while talking, or press it once to start and again to send.
mic.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || mic.disabled) return
  mic.setPointerCapture(event.pointerId)
  listening.press()
})
mic.addEventListener('pointerup', () => listening.release())
mic.addEventListener('pointercancel', () => listening.release())
// From the keyboard: press to start, press again to send.
mic.addEventListener('click', (event) => {
  if (event.detail !== 0) return
  listening.press()
  listening.release()
})
drop.addEventListener('click', () => listening.cancel())
fresh.addEventListener('click', () => {
  confirmingDelete = false
  problem = undefined
  listening.cancel()
  hush()
  bridge.newConversation()
  input.focus()
})
trash.addEventListener('click', () => {
  confirmingDelete = true
  problem = undefined
  listening.cancel()
  render()
  log.scrollTop = log.scrollHeight
})

function show(next: ChatState): void {
  const localeChanged = !state || state.locale !== next.locale
  // The words of a message are all there once it leaves `pending`.
  if (pending && !next.pending) voice.end()
  state = next
  pending = next.pending
  // Turned off in the Hub meanwhile.
  if (!next.listen) listening.cancel()
  if (next.voice) voice.setVolume(next.voice)
  else voice.stop()
  if (localeChanged) {
    t = createTranslator(next.locale)
    document.documentElement.lang = next.locale
    applyTexts()
  }
  render()
}

bridge.onState(show)
bridge.onDelta((text) => {
  pending += text
  if (state?.voice && !hushed) voice.push(text)
  renderPending()
})
const ready = bridge.getState().then((initial) => {
  if (!state) show(initial)
  input.focus()
})
// The shortcut's keys are down. The chat took the focus, so it sees them go
// up; when they were let go before that, the next press sends.
let keysDown = false
bridge.onTalk((command) => {
  void ready.then(() => {
    if (command.type === 'cancel') {
      listening.cancel()
    } else if (command.type === 'release') {
      listening.release(command.at)
    } else if (listening.active() || canTalk()) {
      keysDown = command.from === 'key'
      listening.press(command.at)
    } else if (state?.setup || state?.confirm) {
      log.scrollTop = log.scrollHeight
    }
  })
})
window.addEventListener('keyup', () => {
  if (!keysDown) return
  keysDown = false
  listening.release()
})
window.addEventListener('focus', () => {
  if (!listening.active()) input.focus()
})
// The core also closes the chat on Escape; this catches it inside the page too.
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') bridge.close()
})
