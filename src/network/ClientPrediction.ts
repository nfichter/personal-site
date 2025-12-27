// Client-side prediction and reconciliation for smooth multiplayer movement
import type { InputState } from '../types';
import type { CarNetState } from './protocol';

interface PendingInput {
  seq: number;
  input: InputState;
  timestamp: number;
}

// Threshold for correcting position (in units)
const CORRECTION_THRESHOLD = 0.5;
const CORRECTION_LERP_FACTOR = 0.3;

export class ClientPrediction {
  private pendingInputs: PendingInput[] = [];
  private lastAckedSeq: number = 0;

  // Record input for potential replay
  recordInput(seq: number, input: InputState): void {
    this.pendingInputs.push({
      seq,
      input: { ...input },
      timestamp: Date.now(),
    });

    // Limit buffer size (keep last 60 inputs ~1 second at 60fps)
    if (this.pendingInputs.length > 60) {
      this.pendingInputs.shift();
    }
  }

  // When server acknowledges an input, remove old inputs
  acknowledgeInput(seq: number): void {
    this.lastAckedSeq = seq;
    // Remove all inputs up to and including the acknowledged sequence
    this.pendingInputs = this.pendingInputs.filter((input) => input.seq > seq);
  }

  // Reconcile local state with server state
  // Returns correction to apply (or null if no correction needed)
  reconcile(
    serverState: CarNetState,
    localState: { x: number; y: number; z: number; rotation: number }
  ): { x: number; y: number; z: number; rotation: number } | null {
    // Calculate position error
    const dx = serverState.x - localState.x;
    const dy = serverState.y - localState.y;
    const dz = serverState.z - localState.z;
    const positionError = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // If error is below threshold, no correction needed
    if (positionError < CORRECTION_THRESHOLD) {
      return null;
    }

    // Blend toward server position
    return {
      x: localState.x + dx * CORRECTION_LERP_FACTOR,
      y: localState.y + dy * CORRECTION_LERP_FACTOR,
      z: localState.z + dz * CORRECTION_LERP_FACTOR,
      rotation: this.lerpAngle(localState.rotation, serverState.rotation, CORRECTION_LERP_FACTOR),
    };
  }

  // Get pending inputs that need to be replayed
  getPendingInputs(): PendingInput[] {
    return [...this.pendingInputs];
  }

  // Get the last acknowledged sequence number
  getLastAckedSeq(): number {
    return this.lastAckedSeq;
  }

  // Clear all pending inputs (e.g., on reconnect)
  clear(): void {
    this.pendingInputs = [];
    this.lastAckedSeq = 0;
  }

  // Lerp between two angles (handles wraparound)
  private lerpAngle(from: number, to: number, t: number): number {
    let diff = to - from;

    // Normalize to -PI to PI
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    return from + diff * t;
  }
}

export const clientPrediction = new ClientPrediction();
