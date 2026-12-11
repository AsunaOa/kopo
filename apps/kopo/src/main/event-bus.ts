// A small typed event bus for the core. `Events` maps each event name to its payload.

export type Unsubscribe = () => void

export interface EventBus<Events extends object> {
  on<K extends keyof Events>(type: K, handler: (payload: Events[K]) => void): Unsubscribe
  emit<K extends keyof Events>(type: K, payload: Events[K]): void
}

// A handler that throws is reported through `onError` and does not stop the others.
export function createEventBus<Events extends object>(
  onError: (error: unknown, type: keyof Events) => void = (error, type) =>
    console.error(`Event handler for ${String(type)} failed:`, error),
): EventBus<Events> {
  // Each set only ever holds handlers for its own key, so the payload type matches.
  type Handler = (payload: unknown) => void
  const handlers = new Map<keyof Events, Set<Handler>>()

  return {
    on(type, handler) {
      let set = handlers.get(type)
      if (!set) {
        set = new Set()
        handlers.set(type, set)
      }
      const entry = handler as Handler
      set.add(entry)
      return () => {
        set.delete(entry)
      }
    },
    emit(type, payload) {
      const set = handlers.get(type)
      if (!set) return
      // Copy, so handlers can unsubscribe while the event is being sent.
      for (const handler of [...set]) {
        try {
          handler(payload)
        } catch (error) {
          onError(error, type)
        }
      }
    },
  }
}
