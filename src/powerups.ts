// Powerup System

import type { PowerupType, Powerup, ActiveEffect, SpawnPoint } from './types';

export const POWERUP_TYPES: Record<string, PowerupType> = {
  SPEED_BOOST: {
    name: 'Speed Boost',
    duration: 5.0,
    color: [1.0, 0.45, 0.0], // Orange
    effect: 'speed',
  },
  NITRO: {
    name: 'Nitro',
    duration: 0.5,
    color: [1.0, 0.1, 0.1], // Red
    effect: 'nitro',
  },
  SHIELD: {
    name: 'Shield',
    duration: 4.0,
    color: [0.0, 0.4, 0.8], // Blue
    effect: 'shield',
  },
  SLOW_MO: {
    name: 'Slow-Mo',
    duration: 3.0,
    color: [0.6, 0.2, 0.8], // Purple
    effect: 'slowmo',
  },
  MAGNET: {
    name: 'Magnet',
    duration: 6.0,
    color: [0.0, 0.8, 0.3], // Green
    effect: 'magnet',
  },
  JUMP: {
    name: 'Jump',
    duration: 0.1, // Instant effect
    color: [0.9, 0.9, 0.2], // Yellow
    effect: 'jump',
  },
};

interface ActiveEffectInternal extends ActiveEffect {
  powerupType: PowerupType;
}

export class PowerupManager {
  private activePowerups: Powerup[] = [];
  private activeEffects: ActiveEffectInternal[] = [];
  private rotationTime: number = 0;

  // Spawn a powerup at a specific position
  spawnPowerup(x: number, z: number, type: PowerupType | null = null): void {
    const types = Object.values(POWERUP_TYPES);
    const powerupType = type || types[Math.floor(Math.random() * types.length)];
    
    this.activePowerups.push({
      x,
      y: 0.5, // Floating above ground
      z,
      type: powerupType,
      rotation: 0,
      collected: false,
      pulsePhase: Math.random() * Math.PI * 2,
    });
  }

  // Spawn powerups at specific locations
  spawnPowerupsAtLocations(locations: SpawnPoint[]): void {
    locations.forEach(loc => {
      const type = loc.type ? POWERUP_TYPES[loc.type] : null;
      this.spawnPowerup(loc.x, loc.z, type || null);
    });
  }

  // Check collision with car position
  checkCollision(carX: number, carY: number, carZ: number): Powerup | null {
    const COLLECTION_RADIUS = 1.0;
    
    for (let i = this.activePowerups.length - 1; i >= 0; i--) {
      const powerup = this.activePowerups[i];
      
      if (powerup.collected) continue;
      
      const dx = powerup.x - carX;
      const dz = powerup.z - carZ;
      const distance = Math.sqrt(dx * dx + dz * dz);
      
      if (distance < COLLECTION_RADIUS) {
        powerup.collected = true;
        this.applyEffect(powerup.type);
        
        // Remove powerup after a short delay
        setTimeout(() => {
          const index = this.activePowerups.indexOf(powerup);
          if (index > -1) {
            this.activePowerups.splice(index, 1);
          }
        }, 100);
        
        return powerup;
      }
    }
    
    return null;
  }

  // Apply a powerup effect
  private applyEffect(powerupType: PowerupType): void {
    // Check if effect already active (stack or replace)
    const existingIndex = this.activeEffects.findIndex(e => e.type === powerupType.effect);
    
    if (existingIndex >= 0) {
      // Reset timer if already active
      this.activeEffects[existingIndex].timeRemaining = powerupType.duration;
    } else {
      // Add new effect
      this.activeEffects.push({
        type: powerupType.effect,
        timeRemaining: powerupType.duration,
        powerupType: powerupType,
      });
    }
  }

  // Update active effects (tick down timers)
  update(deltaTime: number): void {
    this.rotationTime += deltaTime;
    
    // Update powerup animations
    for (const powerup of this.activePowerups) {
      if (!powerup.collected) {
        powerup.rotation = this.rotationTime * 1.5;
        powerup.pulsePhase += deltaTime * 2;
        powerup.y = 0.5 + Math.sin(powerup.pulsePhase) * 0.15;
      }
    }
    
    // Update active effects
    for (let i = this.activeEffects.length - 1; i >= 0; i--) {
      const effect = this.activeEffects[i];
      effect.timeRemaining -= deltaTime;
      
      if (effect.timeRemaining <= 0) {
        this.activeEffects.splice(i, 1);
      }
    }
  }

  // Get active effects
  getActiveEffects(): ActiveEffect[] {
    return this.activeEffects.map(e => ({
      type: e.type,
      timeRemaining: e.timeRemaining,
    }));
  }

  // Check if a specific effect is active
  hasEffect(effectType: string): boolean {
    return this.activeEffects.some(e => e.type === effectType);
  }

  // Get effect strength (for gradual effects)
  getEffectStrength(effectType: string): number {
    const effect = this.activeEffects.find(e => e.type === effectType);
    if (!effect) return 0;
    
    // Return normalized strength (0-1) based on time remaining
    return Math.min(1, effect.timeRemaining / effect.powerupType.duration);
  }

  // Get active powerups
  getPowerups(): Powerup[] {
    return this.activePowerups.filter(p => !p.collected);
  }

  // Reset all powerups
  reset(): void {
    this.activePowerups = [];
    this.activeEffects = [];
    this.rotationTime = 0;
  }
}

