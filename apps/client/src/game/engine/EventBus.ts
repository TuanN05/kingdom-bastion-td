import type { GameEngineEvent } from '@kingdom-bastion/shared';

export type EngineEventListener = (event: GameEngineEvent) => void;

export class EventBus {
  private listeners = new Set<EngineEventListener>();

  subscribe(listener: EngineEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: GameEngineEvent): void {
    // Snapshot listeners to remain safe if a listener unsubscribes during emit
    const snapshot = Array.from(this.listeners);
    for (const listener of snapshot) {
      if (this.listeners.has(listener)) {
        listener(event);
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
