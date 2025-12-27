// Race Track Map - "Speed Circuit"

import type { MapConfig } from '../types';

export const racetrackMap: MapConfig = {
  id: 'racetrack',
  name: 'Speed Circuit',
  description: 'Racing track with checkpoints and lap timing',
  type: 'track',
  size: 50,
  spawnPoint: [0, 0, -30], // Start line
  color: [0.2, 0.2, 0.25], // Dark gray pavement
  
  // Checkpoints (must be passed in order)
  checkpoints: [
    { x: 0, z: -30, width: 8, order: 0 }, // Start/Finish
    { x: 20, z: -20, width: 6, order: 1 },
    { x: 30, z: 0, width: 6, order: 2 },
    { x: 20, z: 20, width: 6, order: 3 },
    { x: 0, z: 30, width: 6, order: 4 },
    { x: -20, z: 20, width: 6, order: 5 },
    { x: -30, z: 0, width: 6, order: 6 },
    { x: -20, z: -20, width: 6, order: 7 },
  ],
  
  laps: 3, // Number of laps to complete
  
  // Brick spawns along track
  brickSpawns: [
    // Straight sections
    { x: 10, z: -25 }, { x: 15, z: -22 }, { x: 25, z: -15 },
    { x: 25, z: -5 }, { x: 25, z: 5 }, { x: 25, z: 15 },
    { x: 15, z: 22 }, { x: 10, z: 25 }, { x: 0, z: 25 },
    { x: -10, z: 25 }, { x: -15, z: 22 }, { x: -25, z: 15 },
    { x: -25, z: 5 }, { x: -25, z: -5 }, { x: -25, z: -15 },
    { x: -15, z: -22 }, { x: -10, z: -25 }, { x: 0, z: -25 },
    
    // Inner track area
    { x: 5, z: -10 }, { x: 10, z: -5 }, { x: 10, z: 5 },
    { x: 5, z: 10 }, { x: -5, z: 10 }, { x: -10, z: 5 },
    { x: -10, z: -5 }, { x: -5, z: -10 },
  ],
  
  // Powerup spawns at strategic locations
  powerupSpawns: [
    { x: 0, z: -30 }, // Start line
    { x: 30, z: 0 }, // Mid-track
    { x: 0, z: 30 }, // Top
    { x: -30, z: 0 }, // Left side
  ],
  
  // Track walls (inner and outer boundaries)
  walls: {
    outer: {
      width: 4,
      height: 0.6,
      distance: 35, // Distance from center
    },
    inner: {
      width: 2,
      height: 0.4,
      distance: 12, // Distance from center
    },
  },
  
  // Shortcuts (risky jumps)
  shortcuts: [
    { x: 15, z: -15, width: 3, height: 1.5 }, // Jump over inner track
    { x: -15, z: 15, width: 3, height: 1.5 },
  ],
};

