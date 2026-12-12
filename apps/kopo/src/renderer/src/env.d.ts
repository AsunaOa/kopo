import type { CompanionBridge } from '../../shared/companion'
import type { HubBridge } from '../../shared/hub'

declare global {
  interface Window {
    kopoCompanion: CompanionBridge
    // Only in the Hub window.
    kopoHub: HubBridge
  }
}
