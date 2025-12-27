// Map Registry

import { playgroundMap } from './playground';
import { racetrackMap } from './racetrack';
import type { MapConfig } from '../types';

// Simple training ground map
const trainingGroundMap: MapConfig = {
  id: 'basic',
  name: 'Training Ground',
  description: 'A simple open area to practice driving',
  type: 'freeRoam',
  size: 40,
  spawnPoint: [0, 0, 0],
  color: [0.15, 0.4, 0.15], // Green baseplate
  obstacles: [],
  brickSpawns: [
    { x: 5, z: 5 }, { x: -8, z: 10 }, { x: 12, z: -5 },
    { x: -15, z: -8 }, { x: 18, z: 12 }, { x: -10, z: -15 },
    { x: 15, z: -18 }, { x: -5, z: 20 }, { x: 10, z: 8 },
    { x: -12, z: -12 }, { x: 20, z: -10 }, { x: -18, z: 5 },
  ],
  powerupSpawns: [
    { x: 0, z: 0 }, { x: 10, z: 10 }, { x: -10, z: -10 },
    { x: 15, z: -15 }, { x: -15, z: 15 },
  ],
};

export const maps: MapConfig[] = [
  trainingGroundMap,
  playgroundMap,
  racetrackMap,
];

export function getMapById(id: string): MapConfig | undefined {
  return maps.find(m => m.id === id);
}

