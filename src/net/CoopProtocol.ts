export type CoopConnectionState = 'offline' | 'connecting' | 'connected' | 'error';

export interface CoopPlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: string;
  hp: number;
  color: number;
  inVehicle: boolean;
  vehicleKind?: string;
}

export interface CoopJoinMessage {
  type: 'join';
  room: string;
  name: string;
  color: number;
}

export interface CoopStateMessage {
  type: 'state';
  room: string;
  state: CoopPlayerState;
}

export interface CoopSpellMessage {
  type: 'spell_cast';
  room: string;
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
}

export interface CoopChatMessage {
  type: 'chat';
  room: string;
  peerId: string;
  name: string;
  text: string;
  ts: number;
}

export interface CoopWelcomeMessage {
  type: 'welcome';
  peerId: string;
  room: string;
  peers: CoopPlayerState[];
}

export interface CoopPeerLeaveMessage {
  type: 'peer_leave';
  peerId: string;
}

export type CoopInboundMessage =
  | CoopWelcomeMessage
  | CoopStateMessage
  | CoopSpellMessage
  | CoopChatMessage
  | CoopPeerLeaveMessage;

export type CoopOutboundMessage =
  | CoopJoinMessage
  | CoopStateMessage
  | CoopSpellMessage
  | CoopChatMessage;

export const DEFAULT_COOP_ROOM = 'jelly-1';
export const COOP_SEND_INTERVAL_SEC = 1 / 13; // ~13 Hz low-bandwidth mobile/LAN sync
