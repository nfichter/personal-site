// Collectibles System - LEGO Brick Collection

import type { BrickType, Brick } from './types';

export const BRICK_TYPES: Record<string, BrickType> = {
  RED_2x4: { name: 'Red 2x4', color: [0.8, 0.1, 0.1], value: 1, size: [0.8, 0.3, 0.4] },
  BLUE_2x2: { name: 'Blue 2x2', color: [0.0, 0.3, 0.7], value: 1, size: [0.4, 0.3, 0.4] },
  YELLOW_1x4: { name: 'Yellow 1x4', color: [1.0, 0.85, 0.0], value: 1, size: [0.2, 0.3, 0.8] },
  GREEN_2x4: { name: 'Green 2x4', color: [0.0, 0.5, 0.2], value: 1, size: [0.8, 0.3, 0.4] },
  ORANGE_2x2: { name: 'Orange 2x2', color: [1.0, 0.45, 0.0], value: 1, size: [0.4, 0.3, 0.4] },
  WHITE_1x2: { name: 'White 1x2', color: [0.95, 0.95, 0.95], value: 1, size: [0.2, 0.3, 0.4] },
};

const BRICKS_NEEDED_FOR_BUILD = 50; // Total bricks needed to complete build

export class CollectibleManager {
  private bricks: Brick[] = [];
  private collectedCount: number = 0;
  private buildProgress: number = 0;
  private rotationTime: number = 0;

  // Spawn a brick at a specific position
  spawnBrick(x: number, z: number, type: BrickType | null = null): void {
    const types = Object.values(BRICK_TYPES);
    const brickType = type || types[Math.floor(Math.random() * types.length)];
    
    this.bricks.push({
      x,
      y: 0.3, // Slightly above ground
      z,
      type: brickType,
      rotation: 0,
      collected: false,
    });
  }

  // Spawn multiple bricks in an area
  spawnBricksInArea(centerX: number, centerZ: number, radius: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const distance = Math.random() * radius;
      const x = centerX + Math.cos(angle) * distance;
      const z = centerZ + Math.sin(angle) * distance;
      this.spawnBrick(x, z);
    }
  }

  // Check collision with car position
  checkCollision(carX: number, carY: number, carZ: number): Brick | null {
    const COLLECTION_RADIUS = 0.8;
    
    for (let i = this.bricks.length - 1; i >= 0; i--) {
      const brick = this.bricks[i];
      
      if (brick.collected) continue;
      
      const dx = brick.x - carX;
      const dz = brick.z - carZ;
      const distance = Math.sqrt(dx * dx + dz * dz);
      
      if (distance < COLLECTION_RADIUS) {
        brick.collected = true;
        this.collectedCount++;
        this.updateBuildProgress();
        
        // Remove brick after a short delay (for visual feedback)
        setTimeout(() => {
          const index = this.bricks.indexOf(brick);
          if (index > -1) {
            this.bricks.splice(index, 1);
          }
        }, 100);
        
        return brick;
      }
    }
    
    return null;
  }

  // Update build progress percentage
  private updateBuildProgress(): void {
    this.buildProgress = Math.min(100, (this.collectedCount / BRICKS_NEEDED_FOR_BUILD) * 100);
  }

  // Get build progress (0-1)
  getBuildProgress(): number {
    return this.buildProgress / 100;
  }

  // Get collected count
  getCollectedCount(): number {
    return this.collectedCount;
  }

  // Get active bricks
  getBricks(): Brick[] {
    return this.bricks.filter(b => !b.collected);
  }

  // Update brick animations
  update(deltaTime: number): void {
    this.rotationTime += deltaTime;
    
    for (const brick of this.bricks) {
      if (!brick.collected) {
        // Rotate brick
        brick.rotation = this.rotationTime * 2;
        
        // Bob up and down
        brick.y = 0.3 + Math.sin(this.rotationTime * 3 + brick.x * 0.5) * 0.1;
      }
    }
  }

  // Reset all bricks
  reset(): void {
    this.bricks = [];
    this.collectedCount = 0;
    this.buildProgress = 0;
    this.rotationTime = 0;
  }

  // Get build model geometry based on progress
  getBuildModel(): { progress: number; stage: number } {
    // Returns a simple representation of the build progress
    // For now, just return progress percentage
    // Later this can return actual geometry
    return {
      progress: this.buildProgress,
      stage: Math.floor(this.buildProgress / 20), // 0-4 stages
    };
  }
}

