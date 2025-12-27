// Network state management for remote players
import type { CarNetState, PlayerInfo, CollectibleNetState, PowerupNetState } from './protocol';

interface BufferedState {
  timestamp: number;
  state: CarNetState;
}

// Interpolation delay in milliseconds
const INTERPOLATION_DELAY = 100;

// Maximum buffer size (keeps ~1 second of states at 20 ticks/sec)
const MAX_BUFFER_SIZE = 30;

export class RemoteCarState {
  readonly playerId: string;
  readonly playerInfo: PlayerInfo;
  private stateBuffer: BufferedState[] = [];

  // Interpolated state for rendering
  x: number = 0;
  y: number = 0;
  z: number = 0;
  rotation: number = 0;
  speed: number = 0;
  steerAngle: number = 0;
  wheelRotation: number = 0;
  hasShield: boolean = false;

  constructor(playerId: string, playerInfo: PlayerInfo) {
    this.playerId = playerId;
    this.playerInfo = playerInfo;
  }

  // Add a new state from the server
  pushState(state: CarNetState, serverTimestamp: number): void {
    this.stateBuffer.push({
      timestamp: serverTimestamp,
      state,
    });

    // Limit buffer size
    if (this.stateBuffer.length > MAX_BUFFER_SIZE) {
      this.stateBuffer.shift();
    }
  }

  // Interpolate between buffered states for smooth rendering
  interpolate(renderTime: number): void {
    // Target time is current time minus interpolation delay
    const targetTime = renderTime - INTERPOLATION_DELAY;

    // Need at least 2 states to interpolate
    if (this.stateBuffer.length < 2) {
      // Use latest state if available
      if (this.stateBuffer.length === 1) {
        this.applyState(this.stateBuffer[0].state);
      }
      return;
    }

    // Find the two states to interpolate between
    let beforeState: BufferedState | null = null;
    let afterState: BufferedState | null = null;

    for (let i = 0; i < this.stateBuffer.length - 1; i++) {
      if (
        this.stateBuffer[i].timestamp <= targetTime &&
        this.stateBuffer[i + 1].timestamp >= targetTime
      ) {
        beforeState = this.stateBuffer[i];
        afterState = this.stateBuffer[i + 1];
        break;
      }
    }

    // If no suitable pair found, use the closest states
    if (!beforeState || !afterState) {
      if (targetTime < this.stateBuffer[0].timestamp) {
        // Before all states - use first
        this.applyState(this.stateBuffer[0].state);
      } else {
        // After all states - use last (extrapolate could be added here)
        this.applyState(this.stateBuffer[this.stateBuffer.length - 1].state);
      }
      return;
    }

    // Calculate interpolation factor
    const timeDiff = afterState.timestamp - beforeState.timestamp;
    const t = timeDiff > 0 ? (targetTime - beforeState.timestamp) / timeDiff : 0;

    // Interpolate
    this.x = this.lerp(beforeState.state.x, afterState.state.x, t);
    this.y = this.lerp(beforeState.state.y, afterState.state.y, t);
    this.z = this.lerp(beforeState.state.z, afterState.state.z, t);
    this.rotation = this.lerpAngle(beforeState.state.rotation, afterState.state.rotation, t);
    this.speed = this.lerp(beforeState.state.speed, afterState.state.speed, t);
    this.steerAngle = this.lerp(beforeState.state.steerAngle, afterState.state.steerAngle, t);
    this.wheelRotation = this.lerp(beforeState.state.wheelRotation, afterState.state.wheelRotation, t);
    this.hasShield = afterState.state.hasShield;
  }

  private applyState(state: CarNetState): void {
    this.x = state.x;
    this.y = state.y;
    this.z = state.z;
    this.rotation = state.rotation;
    this.speed = state.speed;
    this.steerAngle = state.steerAngle;
    this.wheelRotation = state.wheelRotation;
    this.hasShield = state.hasShield;
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * Math.max(0, Math.min(1, t));
  }

  private lerpAngle(from: number, to: number, t: number): number {
    let diff = to - from;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return from + diff * t;
  }

  // Clear buffer (e.g., on game restart)
  clearBuffer(): void {
    this.stateBuffer = [];
  }
}

export class NetworkState {
  private remoteCars: Map<string, RemoteCarState> = new Map();
  private localPlayerId: string | null = null;

  // Collectibles and powerups from server
  collectibles: CollectibleNetState[] = [];
  powerups: PowerupNetState[] = [];

  setLocalPlayerId(playerId: string): void {
    this.localPlayerId = playerId;
  }

  getLocalPlayerId(): string | null {
    return this.localPlayerId;
  }

  // Add a remote player
  addRemotePlayer(playerId: string, playerInfo: PlayerInfo): void {
    if (playerId === this.localPlayerId) return; // Don't track local player
    if (!this.remoteCars.has(playerId)) {
      this.remoteCars.set(playerId, new RemoteCarState(playerId, playerInfo));
    }
  }

  // Remove a remote player
  removeRemotePlayer(playerId: string): void {
    this.remoteCars.delete(playerId);
  }

  // Update from server game state
  updateFromServer(
    cars: CarNetState[],
    collectibles: CollectibleNetState[],
    powerups: PowerupNetState[],
    serverTimestamp: number
  ): void {
    // Update remote car states
    for (const carState of cars) {
      if (carState.playerId === this.localPlayerId) continue; // Skip local player

      const remoteCar = this.remoteCars.get(carState.playerId);
      if (remoteCar) {
        remoteCar.pushState(carState, serverTimestamp);
      }
    }

    // Update collectibles and powerups
    this.collectibles = collectibles;
    this.powerups = powerups;
  }

  // Interpolate all remote cars for rendering
  interpolateAll(renderTime: number): void {
    for (const remoteCar of this.remoteCars.values()) {
      remoteCar.interpolate(renderTime);
    }
  }

  // Get all remote cars for rendering
  getRemoteCars(): RemoteCarState[] {
    return Array.from(this.remoteCars.values());
  }

  // Get a specific remote car
  getRemoteCar(playerId: string): RemoteCarState | undefined {
    return this.remoteCars.get(playerId);
  }

  // Get local player's state from server (for reconciliation)
  getLocalPlayerServerState(cars: CarNetState[]): CarNetState | undefined {
    return cars.find((car) => car.playerId === this.localPlayerId);
  }

  // Clear all state
  clear(): void {
    this.remoteCars.clear();
    this.localPlayerId = null;
    this.collectibles = [];
    this.powerups = [];
  }
}

export const networkState = new NetworkState();
