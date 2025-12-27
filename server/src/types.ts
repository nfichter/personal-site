// Server-specific types
import type { WebSocket } from 'ws';
import type { InputState, Vec3, GameMode, PlayerInfo } from './protocol.js';

// Player with socket connection
export interface Player {
  id: string;
  name: string;
  socket: WebSocket;
  ready: boolean;
  isHost: boolean;
  carColor: Vec3;

  // Input state
  currentInput: InputState;
  lastInputSeq: number;
  lastInputTime?: number;
  inputCount?: number;

  // Race state
  currentLap: number;
  currentCheckpoint: number;
  lapTimes: number[];
  finished: boolean;
  finishTime: number | null;
}

// Map configuration (simplified for server)
export interface ServerMapConfig {
  id: string;
  name: string;
  type: 'freeRoam' | 'track';
  size: number;
  spawnPoints: Vec3[];
  checkpoints?: ServerCheckpoint[];
  laps?: number;
}

export interface ServerCheckpoint {
  x: number;
  z: number;
  width: number;
  order: number;
}

// Room state
export type RoomState = 'LOBBY' | 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

// Collectible state
export interface ServerCollectible {
  id: string;
  x: number;
  y: number;
  z: number;
  typeIndex: number;
  rotation: number;
  collected: boolean;
  respawnTime: number | null;
}

// Powerup state
export interface ServerPowerup {
  id: string;
  x: number;
  y: number;
  z: number;
  typeIndex: number;
  rotation: number;
  collected: boolean;
  respawnTime: number | null;
}

// Re-export protocol types
export type { InputState, Vec3, GameMode, PlayerInfo };
