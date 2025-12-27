// Server-side protocol types (mirrors client protocol.ts)
// Kept separate to avoid cross-project import issues

// ============================================
// Basic Types
// ============================================

export type Vec3 = [number, number, number];

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
  powerup: boolean;
}

// ============================================
// Room and Player Types
// ============================================

export type GameMode = 'racing' | 'freeRoam';

export interface PlayerInfo {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  carColor: Vec3;
}

// ============================================
// Network State Types
// ============================================

export interface CarNetState {
  playerId: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  velocityX: number;
  velocityY: number;
  velocityZ: number;
  speed: number;
  steerAngle: number;
  wheelRotation: number;
  hasShield: boolean;
}

export interface CollectibleNetState {
  id: string;
  x: number;
  y: number;
  z: number;
  typeIndex: number;
  rotation: number;
  collected: boolean;
}

export interface PowerupNetState {
  id: string;
  x: number;
  y: number;
  z: number;
  typeIndex: number;
  rotation: number;
  collected: boolean;
}

export interface RaceProgress {
  playerId: string;
  currentLap: number;
  currentCheckpoint: number;
  finished: boolean;
  finishTime: number | null;
  position: number;
}

export interface RaceResult {
  playerId: string;
  playerName: string;
  position: number;
  finishTime: number | null;
  bestLapTime: number | null;
}

// ============================================
// Client -> Server Messages
// ============================================

export type ClientMessage =
  | { type: 'CREATE_ROOM'; playerName: string; mode: GameMode; mapId: string }
  | { type: 'JOIN_ROOM'; roomCode: string; playerName: string }
  | { type: 'LEAVE_ROOM' }
  | { type: 'PLAYER_INPUT'; seq: number; input: InputState; timestamp: number }
  | { type: 'READY_UP' }
  | { type: 'START_GAME' }
  | { type: 'CHAT'; message: string }
  | { type: 'RECONNECT'; playerId: string; reconnectionToken: string }
  | { type: 'PING'; timestamp: number };

// ============================================
// Server -> Client Messages
// ============================================

export type ServerMessage =
  | { type: 'ROOM_CREATED'; roomCode: string; playerId: string }
  | { type: 'ROOM_JOINED'; roomCode: string; playerId: string; players: PlayerInfo[]; mapId: string; mode: GameMode; reconnectionToken: string }
  | { type: 'PLAYER_JOINED'; player: PlayerInfo }
  | { type: 'PLAYER_LEFT'; playerId: string }
  | { type: 'ROOM_STATE'; players: PlayerInfo[]; hostId: string }
  | { type: 'GAME_STARTING'; countdown: number }
  | { type: 'GAME_STARTED' }
  | {
      type: 'GAME_STATE';
      seq: number;
      timestamp: number;
      cars: CarNetState[];
      collectibles: CollectibleNetState[];
      powerups: PowerupNetState[];
    }
  | { type: 'INPUT_ACK'; seq: number }
  | { type: 'RACE_UPDATE'; progress: RaceProgress[] }
  | { type: 'RACE_FINISHED'; results: RaceResult[] }
  | { type: 'CHAT'; playerId: string; playerName: string; message: string }
  | { type: 'PLAYER_DISCONNECTED'; playerId: string; playerName: string }
  | { type: 'PLAYER_RECONNECTED'; playerId: string; playerName: string }
  | { type: 'PONG'; timestamp: number }
  | { type: 'ERROR'; code: string; message: string };

// ============================================
// Room Code Generation
// ============================================

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

// ============================================
// Car Colors for Players
// ============================================

export const PLAYER_COLORS: Vec3[] = [
  [1.0, 0.2, 0.2],   // Red (Player 1)
  [0.2, 0.5, 1.0],   // Blue (Player 2)
  [0.2, 0.8, 0.2],   // Green (Player 3)
  [1.0, 0.8, 0.2],   // Yellow (Player 4)
];

export function getPlayerColor(index: number): Vec3 {
  return PLAYER_COLORS[index % PLAYER_COLORS.length];
}
