// Bridge between the main process and the Hub renderer. A few functions and
// nothing else; the main process checks every value it gets.
import { contextBridge, ipcRenderer } from 'electron'
import {
  hubChannels,
  type HubBridge,
  type HubChangeResult,
  type HubPlugins,
  type HubState,
  type PluginCommandResult,
} from '../shared/hub'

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
  getPlugins: () => ipcRenderer.invoke(hubChannels.getPlugins) as Promise<HubPlugins>,
  runPluginCommand: (command) =>
    ipcRenderer.invoke(hubChannels.pluginCommand, command) as Promise<PluginCommandResult>,
  onPluginsChanged(handler) {
    ipcRenderer.on(hubChannels.pluginsChanged, () => handler())
  },
}

contextBridge.exposeInMainWorld('kopoHub', bridge)
