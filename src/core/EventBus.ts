export interface GameEventMap {
  'magic:cast': {
    spellId: string;
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    targetX?: number;
    targetY?: number;
    targetZ?: number;
    byPlayer: boolean;
  };
  'magic:impact': {
    spellId: string;
    x: number;
    y: number;
    z: number;
    intensity: number;
  };
  'magic:mana': {
    current: number;
    max: number;
  };
  'camera:shake': {
    intensity: number;
    durationSec: number;
  };
  'camera:fovKick': {
    deltaFov: number;
  };
  'physics:hitstop': {
    durationSec: number;
  };
  'ui:toast': {
    speaker: string;
    text: string;
    durationSec?: number;
  };
  'coop:status': {
    state: 'offline' | 'connecting' | 'connected' | 'error';
    room: string;
    peerCount: number;
    detail?: string;
  };
  'coop:spell': {
    peerId: string;
    spellId: string;
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    targetX?: number;
    targetY?: number;
    targetZ?: number;
  };
}

export type GameEventKey = keyof GameEventMap;
type Listener<K extends GameEventKey> = (payload: GameEventMap[K]) => void;

export class EventBus {
  private listeners = new Map<GameEventKey, Set<Listener<GameEventKey>>>();

  public on<K extends GameEventKey>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = listener as Listener<GameEventKey>;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  public emit<K extends GameEventKey>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    for (const listener of set) {
      listener(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
