import * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import {
  COOP_SEND_INTERVAL_SEC,
  DEFAULT_COOP_ROOM,
  type CoopConnectionState,
  type CoopInboundMessage,
  type CoopOutboundMessage,
  type CoopPlayerState,
} from './CoopProtocol.ts';

interface RemoteAvatar {
  id: string;
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  lastState: CoopPlayerState;
}

export class CoopClient {
  private ws: WebSocket | null = null;
  private state: CoopConnectionState = 'offline';
  private peerId = 'local';
  private room = DEFAULT_COOP_ROOM;
  private displayName = 'Player';
  private localColor = 0x45d2ff;
  private sendAccum = 0;

  private events: EventBus;
  private sceneGroup = new THREE.Group();
  private remotes = new Map<string, RemoteAvatar>();
  private sharedBodyGeo: THREE.CapsuleGeometry;
  private sharedHeadGeo: THREE.SphereGeometry;
  private sharedRingGeo: THREE.RingGeometry;

  constructor(scene: THREE.Scene, events: EventBus) {
    this.events = events;
    this.sceneGroup.name = 'CoopRemotePeers';
    scene.add(this.sceneGroup);

    this.sharedBodyGeo = new THREE.CapsuleGeometry(0.32, 0.92, 6, 12);
    this.sharedHeadGeo = new THREE.SphereGeometry(0.24, 12, 10);
    this.sharedRingGeo = new THREE.RingGeometry(0.45, 0.62, 18);
    this.sharedRingGeo.rotateX(-Math.PI * 0.5);

    this.events.on('magic:cast', (payload) => {
      if (!payload.byPlayer || this.state !== 'connected') return;
      this.send({
        type: 'spell_cast',
        room: this.room,
        peerId: this.peerId,
        spellId: payload.spellId,
        originX: payload.originX,
        originY: payload.originY,
        originZ: payload.originZ,
        dirX: payload.dirX,
        dirY: payload.dirY,
        dirZ: payload.dirZ,
        targetX: payload.targetX,
        targetY: payload.targetY,
        targetZ: payload.targetZ,
      });
    });
  }

  public getStatus(): { state: CoopConnectionState; room: string; peerCount: number } {
    return {
      state: this.state,
      room: this.room,
      peerCount: this.remotes.size,
    };
  }

  public connect(serverUrl: string, room = DEFAULT_COOP_ROOM, name = 'Player'): void {
    this.disconnect();
    const trimmed = serverUrl.trim();
    if (!trimmed) {
      this.setState('offline', 'Offline solo mode');
      return;
    }

    this.room = room.trim() || DEFAULT_COOP_ROOM;
    this.displayName = name.trim() || 'Player';
    this.setState('connecting', `Joining ${this.room}...`);

    try {
      const ws = new WebSocket(trimmed);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.send({
          type: 'join',
          room: this.room,
          name: this.displayName,
          color: this.localColor,
        });
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as CoopInboundMessage;
          this.handleMessage(msg);
        } catch {
          // Ignore malformed relay frames
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws === ws) {
          this.ws = null;
          this.clearRemotes();
          this.setState('offline', 'Disconnected (solo mode)');
        }
      });

      ws.addEventListener('error', () => {
        this.setState('error', 'Server unreachable — playing solo offline');
      });
    } catch {
      this.setState('error', 'Invalid WebSocket URL — playing solo offline');
    }
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.clearRemotes();
    this.setState('offline', 'Solo offline mode');
  }

  public update(dt: number, localState: Omit<CoopPlayerState, 'id' | 'name' | 'color'>): void {
    // Smoothly interpolate remote peer avatars
    const alpha = Math.min(1, dt * 11);
    for (const remote of this.remotes.values()) {
      const pos = remote.group.position;
      pos.x = THREE.MathUtils.lerp(pos.x, remote.targetX, alpha);
      pos.y = THREE.MathUtils.lerp(pos.y, remote.targetY, alpha);
      pos.z = THREE.MathUtils.lerp(pos.z, remote.targetZ, alpha);
      remote.group.rotation.y = THREE.MathUtils.lerp(
        remote.group.rotation.y,
        remote.targetYaw,
        alpha,
      );
    }

    if (this.state !== 'connected') return;
    this.sendAccum += dt;
    if (this.sendAccum >= COOP_SEND_INTERVAL_SEC) {
      this.sendAccum = 0;
      this.send({
        type: 'state',
        room: this.room,
        state: {
          id: this.peerId,
          name: this.displayName,
          color: this.localColor,
          ...localState,
        },
      });
    }
  }

  private handleMessage(msg: CoopInboundMessage): void {
    if (msg.type === 'welcome') {
      this.peerId = msg.peerId;
      for (const p of msg.peers) {
        if (p.id !== this.peerId) this.upsertRemote(p);
      }
      this.setState('connected', `Room ${this.room} • ${this.remotes.size + 1} online`);
      this.events.emit('ui:toast', {
        speaker: 'CO-OP',
        text: `Connected to room ${this.room}`,
        durationSec: 2.2,
      });
    } else if (msg.type === 'state') {
      if (msg.state.id !== this.peerId) {
        this.upsertRemote(msg.state);
      }
    } else if (msg.type === 'spell_cast') {
      if (msg.peerId !== this.peerId) {
        this.events.emit('coop:spell', {
          peerId: msg.peerId,
          spellId: msg.spellId,
          originX: msg.originX,
          originY: msg.originY,
          originZ: msg.originZ,
          dirX: msg.dirX,
          dirY: msg.dirY,
          dirZ: msg.dirZ,
          targetX: msg.targetX,
          targetY: msg.targetY,
          targetZ: msg.targetZ,
        });
      }
    } else if (msg.type === 'peer_leave') {
      this.removeRemote(msg.peerId);
    }
  }

  private upsertRemote(state: CoopPlayerState): void {
    let avatar = this.remotes.get(state.id);
    if (!avatar) {
      const group = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: state.color || 0x45d2ff,
        roughness: 0.42,
        metalness: 0.15,
        emissive: state.color || 0x45d2ff,
        emissiveIntensity: 0.16,
      });
      const body = new THREE.Mesh(this.sharedBodyGeo, bodyMat);
      body.position.y = 0.85;
      const head = new THREE.Mesh(this.sharedHeadGeo, bodyMat);
      head.position.y = 1.62;
      const ringMat = new THREE.MeshBasicMaterial({
        color: state.color || 0x45d2ff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(this.sharedRingGeo, ringMat);
      ring.position.y = 0.08;
      group.add(body, head, ring);
      group.position.set(state.x, state.y, state.z);
      this.sceneGroup.add(group);

      avatar = {
        id: state.id,
        group,
        bodyMat,
        targetX: state.x,
        targetY: state.y,
        targetZ: state.z,
        targetYaw: state.yaw,
        lastState: state,
      };
      this.remotes.set(state.id, avatar);
      this.setState(this.state, `Room ${this.room} • ${this.remotes.size + 1} online`);
    } else {
      avatar.targetX = state.x;
      avatar.targetY = state.y;
      avatar.targetZ = state.z;
      avatar.targetYaw = state.yaw;
      avatar.lastState = state;
    }
  }

  private removeRemote(peerId: string): void {
    const avatar = this.remotes.get(peerId);
    if (!avatar) return;
    this.sceneGroup.remove(avatar.group);
    avatar.bodyMat.dispose();
    this.remotes.delete(peerId);
    this.setState(this.state, `Room ${this.room} • ${this.remotes.size + 1} online`);
  }

  private clearRemotes(): void {
    for (const id of [...this.remotes.keys()]) {
      this.removeRemote(id);
    }
  }

  private send(msg: CoopOutboundMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // Ignore send errors on flaky mobile connections
    }
  }

  private setState(state: CoopConnectionState, detail?: string): void {
    this.state = state;
    this.events.emit('coop:status', {
      state,
      room: this.room,
      peerCount: this.remotes.size,
      detail,
    });
  }

  public dispose(): void {
    this.disconnect();
    this.sharedBodyGeo.dispose();
    this.sharedHeadGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sceneGroup.parent?.remove(this.sceneGroup);
  }
}
