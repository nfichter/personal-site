// Rapier.js Physics World Wrapper

import RAPIER from '@dimforge/rapier3d-compat';
import type { Ramp, Obstacle, Vec3, MapConfig } from './types';

export interface CarPhysicsState {
  position: Vec3;
  rotation: number;
  velocity: Vec3;
  angularVelocity: number;
  isGrounded: boolean;
}

export class PhysicsWorld {
  private world: RAPIER.World | null = null;
  private carBodies: Map<string, RAPIER.RigidBody> = new Map();
  private carColliders: Map<string, RAPIER.Collider> = new Map();
  private groundCollider: RAPIER.Collider | null = null;
  private obstacleColliders: RAPIER.Collider[] = [];
  private rampColliders: RAPIER.Collider[] = [];
  private initialized: boolean = false;

  async init(): Promise<void> {
    await RAPIER.init();

    // Create world with gravity
    const gravity = { x: 0.0, y: -20.0, z: 0.0 };
    this.world = new RAPIER.World(gravity);

    // Create ground plane
    const groundDesc = RAPIER.ColliderDesc.cuboid(100, 0.1, 100)
      .setTranslation(0, -0.1, 0)
      .setFriction(0.8)
      .setRestitution(0.0);
    this.groundCollider = this.world.createCollider(groundDesc);

    this.initialized = true;
  }

  isReady(): boolean {
    return this.initialized && this.world !== null;
  }

  createCar(playerId: string, x: number = 0, y: number = 0.5, z: number = 0): void {
    if (!this.world) return;

    // Remove old car for this player if exists
    const oldBody = this.carBodies.get(playerId);
    if (oldBody) {
      this.world.removeRigidBody(oldBody);
      this.carBodies.delete(playerId);
      this.carColliders.delete(playerId);
    }

    // Create car rigid body (dynamic)
    const carBodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(0.3)  // Reduced for better acceleration
      .setAngularDamping(0.8); // Reduced for more responsive turning
    const carBody = this.world.createRigidBody(carBodyDesc);
    this.carBodies.set(playerId, carBody);

    console.log(`Physics car body created for ${playerId} at:`, x, y, z);

    // Create car collider (box shape approximating the LEGO car)
    const carColliderDesc = RAPIER.ColliderDesc.cuboid(0.6, 0.3, 0.9)
      .setFriction(0.3)
      .setRestitution(0.4)
      .setMass(1.5);
    const carCollider = this.world.createCollider(carColliderDesc, carBody);
    this.carColliders.set(playerId, carCollider);
  }

  setEnvironment(ramps: Ramp[], obstacles: Obstacle[], mapSize: number = 40, mapConfig?: MapConfig): void {
    if (!this.world) return;

    // Remove old colliders
    this.obstacleColliders.forEach(collider => {
      this.world!.removeCollider(collider, true);
    });
    this.rampColliders.forEach(collider => {
      this.world!.removeCollider(collider, true);
    });
    this.obstacleColliders = [];
    this.rampColliders = [];

    // Update ground size
    if (this.groundCollider) {
      this.world.removeCollider(this.groundCollider, true);
    }
    const groundDesc = RAPIER.ColliderDesc.cuboid(mapSize, 0.1, mapSize)
      .setTranslation(0, -0.1, 0)
      .setFriction(0.8)
      .setRestitution(0.0);
    this.groundCollider = this.world.createCollider(groundDesc);

    // Add obstacles as static colliders
    obstacles.forEach(obstacle => {
      const halfW = obstacle.w / 2;
      const halfH = obstacle.h / 2;
      const halfD = obstacle.d / 2;

      const colliderDesc = RAPIER.ColliderDesc.cuboid(halfW, halfH, halfD)
        .setTranslation(obstacle.x, halfH, obstacle.z)
        .setFriction(0.5)
        .setRestitution(0.6); // Bouncy obstacles

      const collider = this.world!.createCollider(colliderDesc);
      this.obstacleColliders.push(collider);
    });

    // Add ramps as rotated static colliders
    ramps.forEach(ramp => {
      const rampLength = 6;
      const halfWidth = ramp.width / 2;
      const halfLength = rampLength / 2;

      // Create a thicker box for the ramp surface to prevent clipping
      const thickness = 0.4;
      const slopeAngle = Math.atan2(ramp.height, rampLength);

      // Calculate the actual length of the sloped surface
      const slopeLength = Math.sqrt(rampLength * rampLength + ramp.height * ramp.height);
      const halfSlopeLength = slopeLength / 2;

      // Calculate the center of the ramp along the slope
      // The ramp starts at (ramp.x, 0, ramp.z) and extends in the direction of ramp.angle
      const centerX = ramp.x + Math.sin(ramp.angle) * halfLength;
      const centerZ = ramp.z + Math.cos(ramp.angle) * halfLength;
      const centerY = ramp.height / 2; // Center height of the slope

      // Create quaternion for Y-axis rotation (orientation)
      const halfAngleY = ramp.angle / 2;
      const qY = { x: 0, y: Math.sin(halfAngleY), z: 0, w: Math.cos(halfAngleY) };

      // Create quaternion for X-axis rotation (slope) - negative to tilt up
      const halfAngleX = -slopeAngle / 2;
      const qX = { x: Math.sin(halfAngleX), y: 0, z: 0, w: Math.cos(halfAngleX) };

      // Multiply quaternions: q_combined = qY * qX (apply X rotation first, then Y)
      const qCombined = {
        x: qY.w * qX.x + qY.x * qX.w + qY.y * qX.z - qY.z * qX.y,
        y: qY.w * qX.y - qY.x * qX.z + qY.y * qX.w + qY.z * qX.x,
        z: qY.w * qX.z + qY.x * qX.y - qY.y * qX.x + qY.z * qX.w,
        w: qY.w * qX.w - qY.x * qX.x - qY.y * qX.y - qY.z * qX.z,
      };

      // Create collider with proper dimensions and rotation
      const colliderDesc = RAPIER.ColliderDesc.cuboid(halfWidth, thickness, halfSlopeLength)
        .setTranslation(centerX, centerY, centerZ)
        .setRotation(qCombined)
        .setFriction(0.9) // Higher friction for ramps
        .setRestitution(0.0); // No bounce on ramps

      const collider = this.world!.createCollider(colliderDesc);
      this.rampColliders.push(collider);
    });

    // Add boundary walls
    const wallHeight = 3;
    const wallThickness = 1;
    const walls = [
      { x: 0, z: mapSize, rx: 0, rz: mapSize }, // North
      { x: 0, z: -mapSize, rx: 0, rz: mapSize }, // South
      { x: mapSize, z: 0, rx: mapSize, rz: 0 }, // East
      { x: -mapSize, z: 0, rx: mapSize, rz: 0 }, // West
    ];

    walls.forEach(wall => {
      const isNorthSouth = wall.rx === 0;
      const colliderDesc = RAPIER.ColliderDesc.cuboid(
        isNorthSouth ? mapSize : wallThickness,
        wallHeight,
        isNorthSouth ? wallThickness : mapSize
      )
        .setTranslation(wall.x, wallHeight, wall.z)
        .setFriction(0.3)
        .setRestitution(0.5);

      this.world!.createCollider(colliderDesc);
    });
  }

  applyCarForces(playerId: string, forward: number, turn: number, brake: boolean, boost: boolean): void {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return;

    // Get current rotation
    const rotation = carBody.rotation();
    const angle = 2 * Math.atan2(rotation.y, rotation.w);

    // Calculate forward direction
    const forwardX = Math.sin(angle);
    const forwardZ = Math.cos(angle);

    // Apply forward/backward force (increased base force for better responsiveness)
    const baseForce = boost ? 35 : 22;
    const forceMultiplier = forward * baseForce;

    if (forward !== 0 && !brake) {
      carBody.applyImpulse(
        { x: forwardX * forceMultiplier * 0.016, y: 0, z: forwardZ * forceMultiplier * 0.016 },
        true
      );
    }

    // Apply braking (reduce velocity)
    if (brake) {
      const vel = carBody.linvel();
      carBody.setLinvel(
        { x: vel.x * 0.92, y: vel.y, z: vel.z * 0.92 },
        true
      );
    }

    // Apply turning - wheelbase-based physics for natural feel
    // Formula: angularVelocity = speed / turnRadius, where turnRadius = wheelbase / tan(steeringAngle)
    if (turn !== 0) {
      const velocity = carBody.linvel();
      const speed = Math.sqrt(velocity.x * velocity.x + velocity.z * velocity.z);

      // Minimum speed to turn (prevents spinning in place)
      if (speed > 0.1) {
        // Determine forward/backward for reverse steering
        const forwardVelocity = velocity.x * forwardX + velocity.z * forwardZ;
        const steerDirection = forwardVelocity >= 0 ? 1 : -1;

        // Wheelbase-based constants (tune for feel)
        const wheelbase = 1.8;          // Distance between axles (meters)
        const maxSteeringAngle = 0.6;   // ~34° at low speed
        const minSteeringAngle = 0.15;  // ~8.6° at max speed (12 m/s)

        // Reduce steering angle at high speed (power steering feel)
        const speedRatio = Math.min(speed / 12, 1);
        const steeringAngle = maxSteeringAngle - (maxSteeringAngle - minSteeringAngle) * speedRatio;

        // Calculate turn radius and angular velocity
        const effectiveSteering = turn * steeringAngle;
        const turnRadius = wheelbase / Math.tan(Math.abs(effectiveSteering));
        const angularVelocity = (speed / turnRadius) * Math.sign(turn) * steerDirection;

        carBody.setAngvel({ x: 0, y: angularVelocity, z: 0 }, true);
      }
    }
    // When not turning, angular damping naturally decays rotation

    // Limit max speed
    const maxSpeed = boost ? 18 : 12;
    const vel = carBody.linvel();
    const currentSpeed = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
    if (currentSpeed > maxSpeed) {
      const scale = maxSpeed / currentSpeed;
      carBody.setLinvel({ x: vel.x * scale, y: vel.y, z: vel.z * scale }, true);
    }
  }

  jump(playerId: string, force: number = 8): void {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return;

    const vel = carBody.linvel();
    // Only jump if roughly grounded (low Y velocity)
    if (Math.abs(vel.y) < 1) {
      carBody.applyImpulse({ x: 0, y: force, z: 0 }, true);
    }
  }

  step(deltaTime: number): void {
    if (!this.world) return;

    // Fixed timestep for stability
    const fixedDt = 1 / 60;
    this.world.timestep = fixedDt;
    this.world.step();
  }

  getCarState(playerId: string): CarPhysicsState | null {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return null;

    const pos = carBody.translation();
    const rot = carBody.rotation();
    const vel = carBody.linvel();
    const angVel = carBody.angvel();

    // Convert quaternion to Y rotation
    const angle = 2 * Math.atan2(rot.y, rot.w);

    // Check if grounded (simple Y velocity check)
    const isGrounded = Math.abs(vel.y) < 0.5 && pos.y < 1.0;

    return {
      position: [pos.x, pos.y, pos.z],
      rotation: angle,
      velocity: [vel.x, vel.y, vel.z],
      angularVelocity: angVel.y,
      isGrounded,
    };
  }

  resetCar(playerId: string, x: number = 0, y: number = 0.5, z: number = 0, rotation: number = 0): void {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) {
      this.createCar(playerId, x, y, z);
      return;
    }

    // Reset position and rotation
    carBody.setTranslation({ x, y, z }, true);
    carBody.setRotation(
      { x: 0, y: Math.sin(rotation / 2), z: 0, w: Math.cos(rotation / 2) },
      true
    );

    // Reset velocities
    carBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    carBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  getSpeed(playerId: string): number {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return 0;
    const vel = carBody.linvel();
    return Math.sqrt(vel.x * vel.x + vel.z * vel.z);
  }

  cleanup(): void {
    // Rapier handles cleanup automatically when world is dropped
    this.world = null;
    this.carBodies.clear();
    this.carColliders.clear();
    this.groundCollider = null;
    this.obstacleColliders = [];
    this.rampColliders = [];
    this.initialized = false;
  }
}
