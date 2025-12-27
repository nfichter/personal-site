// Car Controller with Physics

import type { InputState, ActiveEffect, Vec3, Ramp, Obstacle } from './types';
import type { PhysicsWorld, CarPhysicsState } from './physics';

export class Car {
  // Position and rotation
  x: number = 0;
  y: number = 0;
  z: number = 0;
  rotation: number = 0; // Y-axis rotation in radians

  // Physics
  speed: number = 0;
  velocityX: number = 0; // For bounce physics
  velocityZ: number = 0; // For bounce physics
  maxSpeed: number = 12;
  acceleration: number = 15;
  brakeForce: number = 20;
  friction: number = 5;
  turnSpeed: number = 2.5;

  // Vertical physics for jumps
  velocityY: number = 0;
  gravity: number = -20;
  isGrounded: boolean = true;
  groundY: number = 0;

  // Environment collision data (for fallback physics)
  private ramps: Ramp[] = [];
  private obstacles: Obstacle[] = [];
  private wasOnRamp: boolean = false;
  private lastRampAngle: number = 0;

  // External physics engine reference
  private physicsWorld: PhysicsWorld | null = null;
  private useExternalPhysics: boolean = false;
  private playerId: string = 'player1';

  // Input state
  input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
    powerup: false,
  };

  // Wheel rotation for visual effect
  wheelRotation: number = 0;
  steerAngle: number = 0;

  // Powerup state
  hasShield: boolean = false;

  // Set input state from InputManager
  setInputState(inputState: InputState): void {
    this.input = inputState;
  }

  // Set physics world for Rapier-based physics
  setPhysicsWorld(physics: PhysicsWorld, playerId: string = 'player1'): void {
    this.physicsWorld = physics;
    this.playerId = playerId;
    this.useExternalPhysics = true;
    console.log(`Car ${playerId} connected to physics engine`);
  }

  // Sync state from physics engine
  syncFromPhysics(state: CarPhysicsState): void {
    this.x = state.position[0];
    this.y = state.position[1];
    this.z = state.position[2];
    this.rotation = state.rotation;
    this.velocityX = state.velocity[0];
    this.velocityY = state.velocity[1];
    this.velocityZ = state.velocity[2];
    this.isGrounded = state.isGrounded;
    this.speed = Math.sqrt(state.velocity[0] ** 2 + state.velocity[2] ** 2);
  }

  // Sync state from network (server authoritative)
  syncFromNetwork(state: {
    x: number;
    y: number;
    z: number;
    rotation: number;
    velocityX: number;
    velocityY: number;
    velocityZ: number;
    speed: number;
    steerAngle: number;
    wheelRotation: number;
    hasShield: boolean;
  }): void {
    this.x = state.x;
    this.y = state.y;
    this.z = state.z;
    this.rotation = state.rotation;
    this.velocityX = state.velocityX;
    this.velocityY = state.velocityY;
    this.velocityZ = state.velocityZ;
    this.speed = state.speed;
    this.steerAngle = state.steerAngle;
    this.wheelRotation = state.wheelRotation;
    this.hasShield = state.hasShield;
  }

  // Set environment collision data (for fallback physics)
  setEnvironment(ramps: Ramp[], obstacles: Obstacle[]): void {
    this.ramps = ramps;
    this.obstacles = obstacles;
  }

  // Calculate ground height at position based on ramps
  private getGroundHeightAt(x: number, z: number): { height: number; onRamp: boolean; rampAngle: number; rampRotation: number } {
    let maxHeight = 0;
    let onRamp = false;
    let rampAngle = 0;
    let rampRotation = 0;

    for (const ramp of this.ramps) {
      // Transform car position to ramp's local space
      const dx = x - ramp.x;
      const dz = z - ramp.z;

      // Rotate to ramp's local coordinates
      const cos = Math.cos(-ramp.angle);
      const sin = Math.sin(-ramp.angle);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;

      // Ramp dimensions (ramp extends in local Z direction)
      const rampLength = 6; // Length of the ramp slope
      const halfWidth = ramp.width / 2;

      // Check if car is within ramp bounds
      if (localX >= -halfWidth && localX <= halfWidth && localZ >= 0 && localZ <= rampLength) {
        // Calculate height on ramp based on position along length
        const t = localZ / rampLength; // 0 at base, 1 at top
        const height = t * ramp.height;

        if (height > maxHeight) {
          maxHeight = height;
          onRamp = true;
          // Calculate slope angle for launch
          rampAngle = Math.atan2(ramp.height, rampLength);
          rampRotation = ramp.angle;
        }
      }
    }

    return { height: maxHeight, onRamp, rampAngle, rampRotation };
  }

  // Check and handle obstacle collisions with bounce physics
  private handleObstacleCollisions(deltaTime: number): void {
    const carRadius = 0.8; // Approximate car collision radius
    const restitution = 0.6; // Bounce energy retention

    for (const obstacle of this.obstacles) {
      // Obstacle bounds
      const obsLeft = obstacle.x - obstacle.w / 2;
      const obsRight = obstacle.x + obstacle.w / 2;
      const obsFront = obstacle.z - obstacle.d / 2;
      const obsBack = obstacle.z + obstacle.d / 2;

      // Find closest point on obstacle to car
      const closestX = Math.max(obsLeft, Math.min(this.x, obsRight));
      const closestZ = Math.max(obsFront, Math.min(this.z, obsBack));

      // Check distance
      const dx = this.x - closestX;
      const dz = this.z - closestZ;
      const distance = Math.sqrt(dx * dx + dz * dz);

      if (distance < carRadius && distance > 0) {
        // Collision detected - calculate bounce
        const nx = dx / distance; // Normal X
        const nz = dz / distance; // Normal Z

        // Current velocity
        const vx = Math.sin(this.rotation) * this.speed + this.velocityX;
        const vz = Math.cos(this.rotation) * this.speed + this.velocityZ;

        // Velocity along normal
        const velAlongNormal = vx * nx + vz * nz;

        // Only bounce if moving toward obstacle
        if (velAlongNormal < 0) {
          // Reflect velocity
          const bounceVx = vx - 2 * velAlongNormal * nx;
          const bounceVz = vz - 2 * velAlongNormal * nz;

          // Apply restitution and store as residual velocity
          this.velocityX = bounceVx * restitution;
          this.velocityZ = bounceVz * restitution;

          // Reduce forward speed significantly
          this.speed *= 0.3;

          // Push car out of obstacle
          const pushDistance = carRadius - distance + 0.1;
          this.x += nx * pushDistance;
          this.z += nz * pushDistance;
        }
      }
    }

    // Decay residual velocity
    this.velocityX *= 0.95;
    this.velocityZ *= 0.95;

    // Apply residual velocity to position
    this.x += this.velocityX * deltaTime;
    this.z += this.velocityZ * deltaTime;
  }

  // Legacy method for single-player compatibility
  setupControls(): void {
    // No longer needed - input handled by InputManager
  }

  update(deltaTime: number, activeEffects: ActiveEffect[] = []): void {
    // Get powerup effects
    const hasSpeedBoost = activeEffects.some(e => e.type === 'speed');
    const hasNitro = activeEffects.some(e => e.type === 'nitro');
    const hasShield = activeEffects.some(e => e.type === 'shield');
    const hasSlowMo = activeEffects.some(e => e.type === 'slowmo');

    // Apply slow-mo time scale
    const timeScale = hasSlowMo ? 0.3 : 1.0;
    const scaledDeltaTime = deltaTime * timeScale;

    // Update steer angle for visuals
    this.steerAngle = 0;
    if (this.input.left) this.steerAngle = 0.4;
    if (this.input.right) this.steerAngle = -0.4;

    // If using Rapier physics, apply forces and sync state
    if (this.useExternalPhysics && this.physicsWorld) {
      // Calculate input values for physics
      let forward = 0;
      if (this.input.forward) forward = 1;
      if (this.input.backward) forward = -1;

      let turn = 0;
      if (this.input.left) turn = 1;
      if (this.input.right) turn = -1;

      const boost = hasSpeedBoost || hasNitro;

      // Apply forces to physics engine with player ID
      this.physicsWorld.applyCarForces(this.playerId, forward, turn, this.input.brake, boost);

      // Sync state from physics (done by renderer after physics step)
      // Update wheel rotation based on speed
      this.wheelRotation += this.speed * scaledDeltaTime * 3;

      // Store shield state
      this.hasShield = hasShield;
      return;
    }

    // Fallback: use built-in physics
    // Calculate effective max speed (with speed boost)
    const effectiveMaxSpeed = hasSpeedBoost ? this.maxSpeed * 1.5 : this.maxSpeed;

    // Acceleration / Braking
    if (this.input.forward) {
      this.speed += this.acceleration * scaledDeltaTime;

      // Nitro boost (instant burst)
      if (hasNitro && this.input.forward) {
        this.speed = Math.min(effectiveMaxSpeed * 1.2, this.speed + 8 * scaledDeltaTime);
      }
    }
    if (this.input.backward) {
      this.speed -= this.acceleration * scaledDeltaTime;
    }

    // Handbrake
    if (this.input.brake) {
      if (this.speed > 0) {
        this.speed -= this.brakeForce * scaledDeltaTime;
        if (this.speed < 0) this.speed = 0;
      } else if (this.speed < 0) {
        this.speed += this.brakeForce * scaledDeltaTime;
        if (this.speed > 0) this.speed = 0;
      }
    }

    // Natural friction
    if (!this.input.forward && !this.input.backward && !this.input.brake) {
      if (this.speed > 0) {
        this.speed -= this.friction * scaledDeltaTime;
        if (this.speed < 0) this.speed = 0;
      } else if (this.speed < 0) {
        this.speed += this.friction * scaledDeltaTime;
        if (this.speed > 0) this.speed = 0;
      }
    }

    // Clamp speed
    this.speed = Math.max(-effectiveMaxSpeed * 0.5, Math.min(effectiveMaxSpeed, this.speed));

    // Steering (only when moving)
    const steerFactor = Math.min(Math.abs(this.speed) / 3, 1); // Less steering at low speeds
    const steerDirection = this.speed >= 0 ? 1 : -1; // Reverse steering when going backward

    if (this.input.left) {
      this.rotation += this.turnSpeed * steerFactor * steerDirection * scaledDeltaTime;
    }
    if (this.input.right) {
      this.rotation -= this.turnSpeed * steerFactor * steerDirection * scaledDeltaTime;
    }

    // Move in facing direction
    this.x += Math.sin(this.rotation) * this.speed * scaledDeltaTime;
    this.z += Math.cos(this.rotation) * this.speed * scaledDeltaTime;

    // Handle obstacle collisions (bounce physics)
    this.handleObstacleCollisions(scaledDeltaTime);

    // Calculate ground height from ramps
    const groundInfo = this.getGroundHeightAt(this.x, this.z);
    this.groundY = groundInfo.height;

    // Ramp launch physics - when car leaves ramp at speed, launch into air
    if (this.wasOnRamp && !groundInfo.onRamp && this.isGrounded && Math.abs(this.speed) > 2) {
      // Calculate launch velocity based on speed and ramp angle
      const launchSpeed = Math.abs(this.speed);
      this.velocityY = launchSpeed * Math.sin(this.lastRampAngle) * 0.8;
      this.isGrounded = false;
    }

    // Store ramp state for next frame
    this.wasOnRamp = groundInfo.onRamp;
    this.lastRampAngle = groundInfo.rampAngle;

    // Vertical physics (gravity and ground collision)
    if (!this.isGrounded) {
      this.velocityY += this.gravity * scaledDeltaTime;
      this.y += this.velocityY * scaledDeltaTime;

      // Ground collision
      if (this.y <= this.groundY) {
        this.y = this.groundY;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    } else {
      // Keep car on ground (follow ramp surface)
      this.y = this.groundY;
    }

    // Wheel rotation based on speed
    this.wheelRotation += this.speed * scaledDeltaTime * 3;

    // Store shield state for collision checks
    this.hasShield = hasShield;
  }
  
  // Jump function (called by powerups or ramps)
  jump(force: number = 8): void {
    if (this.isGrounded) {
      this.velocityY = force;
      this.isGrounded = false;
    }
  }

  getPosition(): Vec3 {
    return [this.x, this.y, this.z];
  }

  getRotation(): number {
    return this.rotation;
  }

  // Get forward direction vector
  getForward(): Vec3 {
    return [Math.sin(this.rotation), 0, Math.cos(this.rotation)];
  }

  reset(): void {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.rotation = 0;
    this.speed = 0;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.isGrounded = true;
    this.groundY = 0;
    this.wasOnRamp = false;
    this.lastRampAngle = 0;
  }
}

