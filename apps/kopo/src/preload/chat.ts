// Bridge between the main process and the chat with Kopo. A few functions and
// nothing else; the main process checks every value it gets.
import { contextBridge, ipcRenderer } from 'electron'
import { chatChannels, type ChatBridge, type ChatState } from '../shared/assistant/chat'
import type { TalkCommand } from '../shared/assistant/listen'

const bridge: ChatBridge = {
  getState: () => ipcRenderer.invoke(chatChannels.getState) as Promise<ChatState>,
  send(text) {
    ipcRenderer.send(chatChannels.send, String(text))
  },
  stop() {
    ipcRenderer.send(chatChannels.stop)
  },
  newConversation() {
    ipcRenderer.send(chatChannels.newConversation)
  },
  openSettings() {
    ipcRenderer.send(chatChannels.openSettings)
  },
  close() {
    ipcRenderer.send(chatChannels.close)
  },
  answer(id, answer) {
    ipcRenderer.send(chatChannels.answer, String(id), String(answer))
  },
  deleteConversation() {
    ipcRenderer.send(chatChannels.deleteConversation)
  },
  setTalking(talking) {
    ipcRenderer.send(chatChannels.talking, talking === true)
  },
  setListening(listening) {
    ipcRenderer.send(chatChannels.listening, listening === true)
  },
  sendRecording(wav) {
    ipcRenderer.send(chatChannels.recording, wav)
  },
  onTalk(handler) {
    ipcRenderer.on(chatChannels.talk, (_event, command: TalkCommand) => handler(command))
  },
  onState(handler) {
    ipcRenderer.on(chatChannels.state, (_event, state: ChatState) => handler(state))
  },
  onDelta(handler) {
    ipcRenderer.on(chatChannels.delta, (_event, text: unknown) => {
      if (typeof text === 'string') handler(text)
    })
  },
}

contextBridge.exposeInMainWorld('kopoChat', bridge)
