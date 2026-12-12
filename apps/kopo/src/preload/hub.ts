// Bridge between the main process and the Hub renderer. Four functions and
// nothing else; the main process checks every value it gets.
import { contextBridge, ipcRenderer } from 'electron'
import { hubChannels, type HubBridge, type HubChangeResult, type HubState } from '../shared/hub'

const bridge: HubBridge = {
  getState: () => ipcRenderer.invoke(hubChannels.getState) as Promise<HubState>,
  change: (key, value) =>
    ipcRenderer.invoke(hubChannels.change, key, value) as Promise<HubChangeResult>,
  setCapturing(capturing) {
    ipcRenderer.send(hubChannels.capture, capturing === true)
  },
  onState(handler) {
    ipcRenderer.on(hubChannels.state, (_event, state: HubState) => handler(state))
  },
}

contextBridge.exposeInMainWorld('kopoHub', bridge)
