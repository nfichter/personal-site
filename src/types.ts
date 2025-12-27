// Vector and matrix types
export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

// Geometry data
export interface GeometryData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  vertexCount: number;
}

// Input state
export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
  powerup: boolean;
}

// Active effect
export interface ActiveEffect {
  type: string;
  timeRemaining: number;
}

// Brick type
export interface BrickType {
  name: string;
  color: Vec3;
  value: number;
  size: Vec3;
}

// Brick instance
export interface Brick {
  x: number;
  y: number;
  z: number;
  type: BrickType;
  rotation: number;
  collected: boolean;
}

// Powerup type
export interface PowerupType {
  name: string;
  duration: number;
  color: Vec3;
  effect: string;
}

// Powerup instance
export interface Powerup {
  x: number;
  y: number;
  z: number;
  type: PowerupType;
  rotation: number;
  collected: boolean;
  pulsePhase: number;
}

// Obstacle
export interface Obstacle {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: Vec3;
}

// Spawn point
export interface SpawnPoint {
  x: number;
  z: number;
  type?: string;
}

// Checkpoint
export interface Checkpoint {
  x: number;
  z: number;
  width: number;
  order: number;
}

// Ramp
export interface Ramp {
  x: number;
  z: number;
  width: number;
  height: number;
  angle: number;
}

// Map configuration
export interface MapConfig {
  id: string;
  name: string;
  description: string;
  type: 'freeRoam' | 'track';
  size: number;
  spawnPoint: Vec3;
  color: Vec3;
  obstacles?: Obstacle[];
  brickSpawns?: SpawnPoint[];
  powerupSpawns?: SpawnPoint[];
  checkpoints?: Checkpoint[];
  ramps?: Ramp[];
  laps?: number;
  walls?: {
    outer?: {
      width: number;
      height: number;
      distance: number;
    };
    inner?: {
      width: number;
      height: number;
      distance: number;
    };
  };
  shortcuts?: Array<{
    x: number;
    z: number;
    width: number;
    height: number;
  }>;
  buildPedestal?: {
    x: number;
    z: number;
    size: number;
  };
}

// Track info
export interface TrackInfo {
  currentLap: number;
  totalLaps: number;
  currentCheckpoint: number;
  totalCheckpoints: number;
  lapTimes: number[];
  bestLapTime: number | null;
  lapStartTime: number;
}

// Car interface (for camera following)
export interface CarLike {
  getPosition(): Vec3;
  getRotation(): number;
}

// GameState type (re-exported from gameState.ts)
export type { GameState } from './gameState';

// Editor block
export interface EditorBlock {
  id: string;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: Vec3;
}

// Block preset
export interface BlockPreset {
  name: string;
  w: number;
  h: number;
  d: number;
  color: Vec3;
}

// Stored map data
export interface StoredMap {
  id: string;
  name: string;
  size: number;
  blocks: EditorBlock[];
  spawnPoint: Vec3;
  createdAt: number;
}

// Editor tool mode
export type EditorTool = 'select' | 'place' | 'delete';

