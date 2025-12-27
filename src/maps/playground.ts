// Playground Map - "Brick Yard"

import type { MapConfig } from '../types';

export const playgroundMap: MapConfig = {
  id: 'playground',
  name: 'Brick Yard',
  description: 'Open playground with ramps, obstacles, and stunt zones',
  type: 'freeRoam',
  size: 60,
  spawnPoint: [0, 0, 0],
  color: [0.15, 0.4, 0.15], // Green baseplate
  
  // Brick spawn locations
  brickSpawns: [
    // Central area
    { x: 5, z: 5 }, { x: -5, z: 5 }, { x: 5, z: -5 }, { x: -5, z: -5 },
    { x: 0, z: 8 }, { x: 8, z: 0 }, { x: 0, z: -8 }, { x: -8, z: 0 },
    
    // Around ramps
    { x: 20, z: 20 }, { x: 22, z: 18 }, { x: 18, z: 22 },
    { x: -20, z: 20 }, { x: -22, z: 18 }, { x: -18, z: 22 },
    { x: 20, z: -20 }, { x: 22, z: -18 }, { x: -18, z: -22 },
    { x: -20, z: -20 }, { x: -22, z: -18 }, { x: -18, z: -22 },
    
    // Stunt zones
    { x: 15, z: 0 }, { x: -15, z: 0 }, { x: 0, z: 15 }, { x: 0, z: -15 },
    { x: 25, z: 10 }, { x: -25, z: -10 }, { x: 10, z: 25 }, { x: -10, z: -25 },
    
    // Scattered around
    { x: 30, z: 15 }, { x: -30, z: 15 }, { x: 30, z: -15 }, { x: -30, z: -15 },
    { x: 15, z: 30 }, { x: -15, z: 30 }, { x: 15, z: -30 }, { x: -15, z: -30 },
    { x: 35, z: 5 }, { x: -35, z: 5 }, { x: 5, z: 35 }, { x: -5, z: -35 },
  ],
  
  // Powerup spawn locations
  powerupSpawns: [
    { x: 0, z: 0 },
    { x: 20, z: 20 },
    { x: -20, z: -20 },
    { x: 25, z: -10 },
    { x: -25, z: 10 },
    { x: 0, z: 25 },
    { x: 0, z: -25 },
    { x: 30, z: 0 },
    { x: -30, z: 0 },
  ],
  
  // Obstacles (will be rendered as LEGO blocks)
  obstacles: [
    // Central half-pipe area (will be rendered separately)
    // Towers
    { x: 25, z: 25, w: 3, h: 1.5, d: 3, color: [0.8, 0.1, 0.1] },
    { x: -25, z: 25, w: 3, h: 1.5, d: 3, color: [0.0, 0.3, 0.7] },
    { x: 25, z: -25, w: 3, h: 1.5, d: 3, color: [1.0, 0.85, 0.0] },
    { x: -25, z: -25, w: 3, h: 1.5, d: 3, color: [0.0, 0.5, 0.2] },
    
    // Scattered blocks
    { x: 15, z: 10, w: 2, h: 0.8, d: 2, color: [0.5, 0.5, 0.5] },
    { x: -15, z: -10, w: 2.5, h: 0.6, d: 2.5, color: [0.9, 0.5, 0.0] },
    { x: 10, z: -20, w: 1.5, h: 1.0, d: 3, color: [0.0, 0.4, 0.7] },
    { x: -10, z: 20, w: 3, h: 0.5, d: 1.5, color: [0.7, 0.0, 0.5] },
  ],
  
  // Ramps (will be rendered separately)
  ramps: [
    { x: 20, z: 20, width: 4, height: 2, angle: Math.PI / 4 },
    { x: -20, z: 20, width: 4, height: 2, angle: -Math.PI / 4 },
    { x: 20, z: -20, width: 4, height: 2, angle: Math.PI / 4 + Math.PI / 2 },
    { x: -20, z: -20, width: 4, height: 2, angle: -Math.PI / 4 - Math.PI / 2 },
  ],
  
  // Build pedestal location (where build model appears)
  buildPedestal: { x: 50, z: 50, size: 3 },
};

