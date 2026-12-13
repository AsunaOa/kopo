import type { ChatBridge } from '../../shared/assistant/chat'
import type { CompanionBridge } from '../../shared/companion'
import type { HubBridge } from '../../shared/hub'

declare global {
  interface Window {
    kopoCompanion: CompanionBridge
    // Only in the Hub window.
    kopoHub: HubBridge
    // Only in the chat with Kopo.
    kopoChat: ChatBridge
  }
}
