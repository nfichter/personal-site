// Input Manager

import type { InputState } from './types';

export interface ControlScheme {
  forward: string[];
  backward: string[];
  left: string[];
  right: string[];
  brake: string[];
  powerup: string[];
}

export const CONTROL_SCHEMES: Record<string, ControlScheme> = {
  player1: {
    forward: ['KeyW'],
    backward: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    brake: ['ShiftLeft'],
    powerup: ['KeyE'],
  },
};

export class InputManager {
  private inputStates: Record<string, InputState> = {
    player1: {
      forward: false,
      backward: false,
      left: false,
      right: false,
      brake: false,
      powerup: false,
    },
  };
  
  constructor() {
    this.setupListeners();
  }

  private setupListeners(): void {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
  }

  private onKeyDown(e: KeyboardEvent): void {
    // Prevent default for game keys
    if (this.isGameKey(e.code)) {
      e.preventDefault();
    }
    
    // Check each player's control scheme
    Object.keys(CONTROL_SCHEMES).forEach(playerId => {
      const scheme = CONTROL_SCHEMES[playerId];
      const state = this.inputStates[playerId];
      
      if (scheme.forward.includes(e.code)) {
        state.forward = true;
      }
      if (scheme.backward.includes(e.code)) {
        state.backward = true;
      }
      if (scheme.left.includes(e.code)) {
        state.left = true;
      }
      if (scheme.right.includes(e.code)) {
        state.right = true;
      }
      if (scheme.brake.includes(e.code)) {
        state.brake = true;
      }
      if (scheme.powerup.includes(e.code)) {
        state.powerup = true;
      }
    });
  }

  private onKeyUp(e: KeyboardEvent): void {
    // Check each player's control scheme
    Object.keys(CONTROL_SCHEMES).forEach(playerId => {
      const scheme = CONTROL_SCHEMES[playerId];
      const state = this.inputStates[playerId];
      
      if (scheme.forward.includes(e.code)) {
        state.forward = false;
      }
      if (scheme.backward.includes(e.code)) {
        state.backward = false;
      }
      if (scheme.left.includes(e.code)) {
        state.left = false;
      }
      if (scheme.right.includes(e.code)) {
        state.right = false;
      }
      if (scheme.brake.includes(e.code)) {
        state.brake = false;
      }
      if (scheme.powerup.includes(e.code)) {
        state.powerup = false;
      }
    });
  }

  private isGameKey(code: string): boolean {
    // Check if key is used by any control scheme
    return Object.values(CONTROL_SCHEMES).some(scheme => {
      return Object.values(scheme).flat().includes(code);
    });
  }

  getInputState(playerId: string): InputState {
    return this.inputStates[playerId] || this.inputStates.player1;
  }

  reset(): void {
    Object.keys(this.inputStates).forEach(playerId => {
      Object.keys(this.inputStates[playerId]).forEach(key => {
        (this.inputStates[playerId] as any)[key] = false;
      });
    });
  }
}

