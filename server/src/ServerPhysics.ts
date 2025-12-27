// Server-side Rapier Physics World
// Mirrors the client physics.ts for authoritative server simulation

import RAPIER from '@dimforge/rapier3d-compat';
import type { InputState, Vec3, CarNetState } from './protocol.js';

export interface Ramp {
  x: number;
  z: number;
  width: number;
  height: number;
  angle: number;
}

export interface Obstacle {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface Checkpoint {
  x: number;
  z: number;
  width: number;
  order: number;
}

export class ServerPhysics {
  private world: RAPIER.World | null = null;
  private carBodies: Map<string, RAPIER.RigidBody> = new Map();
  private carColliders: Map<string, RAPIER.Collider> = new Map();
  private groundCollider: RAPIER.Collider | null = null;
  private obstacleColliders: RAPIER.Collider[] = [];
  private rampColliders: RAPIER.Collider[] = [];
  private initialized: boolean = false;

  // Car state tracking
  private carSteerAngles: Map<string, number> = new Map();
  private carWheelRotations: Map<string, number> = new Map();
  private carShields: Map<string, boolean> = new Map();

  async init(): Promise<void> {
    await RAPIER.init();

    // Create world with gravity
    const gravity = { x: 0.0, y: -20.0, z: 0.0 };
    this.world = new RAPIER.World(gravity);

    // Create default ground plane
    const groundDesc = RAPIER.ColliderDesc.cuboid(100, 0.1, 100)
      .setTranslation(0, -0.1, 0)
      .setFriction(0.8)
      .setRestitution(0.0);
    this.groundCollider = this.world.createCollider(groundDesc);

    this.initialized = true;
    console.log('Server physics initialized');
  }

  isReady(): boolean {
    return this.initialized && this.world !== null;
  }

  createCar(playerId: string, x: number = 0, y: number = 0.5, z: number = 0): void {
    if (!this.world) return;

    // Remove old car if exists
    this.removeCar(playerId);

    // Create car rigid body
    const carBodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(0.3)
      .setAngularDamping(0.8);
    const carBody = this.world.createRigidBody(carBodyDesc);
    this.carBodies.set(playerId, carBody);

    // Create car collider
    const carColliderDesc = RAPIER.ColliderDesc.cuboid(0.6, 0.3, 0.9)
      .setFriction(0.3)
      .setRestitution(0.4)
      .setMass(1.5);
    const carCollider = this.world.createCollider(carColliderDesc, carBody);
    this.carColliders.set(playerId, carCollider);

    // Initialize state tracking
    this.carSteerAngles.set(playerId, 0);
    this.carWheelRotations.set(playerId, 0);
    this.carShields.set(playerId, false);

    console.log(`Physics car created for ${playerId} at (${x}, ${y}, ${z})`);
  }

  removeCar(playerId: string): void {
    if (!this.world) return;

    const carBody = this.carBodies.get(playerId);
    if (carBody) {
      this.world.removeRigidBody(carBody);
      this.carBodies.delete(playerId);
      this.carColliders.delete(playerId);
      this.carSteerAngles.delete(playerId);
      this.carWheelRotations.delete(playerId);
      this.carShields.delete(playerId);
    }
  }

  setEnvironment(ramps: Ramp[], obstacles: Obstacle[], mapSize: number = 40): void {
    if (!this.world) return;

    // Clear old colliders
    this.obstacleColliders.forEach((collider) => {
      this.world!.removeCollider(collider, true);
    });
    this.rampColliders.forEach((collider) => {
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

    // Add obstacles
    obstacles.forEach((obstacle) => {
      const halfW = obstacle.w / 2;
      const halfH = obstacle.h / 2;
      const halfD = obstacle.d / 2;

      const colliderDesc = RAPIER.ColliderDesc.cuboid(halfW, halfH, halfD)
        .setTranslation(obstacle.x, halfH, obstacle.z)
        .setFriction(0.5)
        .setRestitution(0.6);

      const collider = this.world!.createCollider(colliderDesc);
      this.obstacleColliders.push(collider);
    });

    // Add ramps
    ramps.forEach((ramp) => {
      const rampLength = 6;
      const halfWidth = ramp.width / 2;
      const thickness = 0.4;
      const slopeAngle = Math.atan2(ramp.height, rampLength);
      const slopeLength = Math.sqrt(rampLength * rampLength + ramp.height * ramp.height);
      const halfSlopeLength = slopeLength / 2;
      const halfLength = rampLength / 2;

      const centerX = ramp.x + Math.sin(ramp.angle) * halfLength;
      const centerZ = ramp.z + Math.cos(ramp.angle) * halfLength;
      const centerY = ramp.height / 2;

      // Quaternion rotation
      const halfAngleY = ramp.angle / 2;
      const qY = { x: 0, y: Math.sin(halfAngleY), z: 0, w: Math.cos(halfAngleY) };
      const halfAngleX = -slopeAngle / 2;
      const qX = { x: Math.sin(halfAngleX), y: 0, z: 0, w: Math.cos(halfAngleX) };

      const qCombined = {
        x: qY.w * qX.x + qY.x * qX.w + qY.y * qX.z - qY.z * qX.y,
        y: qY.w * qX.y - qY.x * qX.z + qY.y * qX.w + qY.z * qX.x,
        z: qY.w * qX.z + qY.x * qX.y - qY.y * qX.x + qY.z * qX.w,
        w: qY.w * qX.w - qY.x * qX.x - qY.y * qX.y - qY.z * qX.z,
      };

      const colliderDesc = RAPIER.ColliderDesc.cuboid(halfWidth, thickness, halfSlopeLength)
        .setTranslation(centerX, centerY, centerZ)
        .setRotation(qCombined)
        .setFriction(0.9)
        .setRestitution(0.0);

      const collider = this.world!.createCollider(colliderDesc);
      this.rampColliders.push(collider);
    });

    // Add boundary walls
    const wallHeight = 3;
    const wallThickness = 1;
    const walls = [
      { x: 0, z: mapSize, isNorthSouth: true },
      { x: 0, z: -mapSize, isNorthSouth: true },
      { x: mapSize, z: 0, isNorthSouth: false },
      { x: -mapSize, z: 0, isNorthSouth: false },
    ];

    walls.forEach((wall) => {
      const colliderDesc = RAPIER.ColliderDesc.cuboid(
        wall.isNorthSouth ? mapSize : wallThickness,
        wallHeight,
        wall.isNorthSouth ? wallThickness : mapSize
      )
        .setTranslation(wall.x, wallHeight, wall.z)
        .setFriction(0.3)
        .setRestitution(0.5);

      this.world!.createCollider(colliderDesc);
    });
  }

  applyInput(playerId: string, input: InputState, boost: boolean = false): void {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return;

    // Get current rotation
    const rotation = carBody.rotation();
    const angle = 2 * Math.atan2(rotation.y, rotation.w);

    // Calculate forward direction
    const forwardX = Math.sin(angle);
    const forwardZ = Math.cos(angle);

    // Forward/backward force
    const forward = input.forward ? 1 : input.backward ? -1 : 0;
    const baseForce = boost ? 35 : 22;
    const forceMultiplier = forward * baseForce;

    if (forward !== 0 && !input.brake) {
      carBody.applyImpulse(
        { x: forwardX * forceMultiplier * 0.016, y: 0, z: forwardZ * forceMultiplier * 0.016 },
        true
      );
    }

    // Braking
    if (input.brake) {
      const vel = carBody.linvel();
      carBody.setLinvel({ x: vel.x * 0.92, y: vel.y, z: vel.z * 0.92 }, true);
    }

    // Turning
    const turn = input.left ? 1 : input.right ? -1 : 0;
    let steerAngle = this.carSteerAngles.get(playerId) || 0;

    if (turn !== 0) {
      const velocity = carBody.linvel();
      const speed = Math.sqrt(velocity.x * velocity.x + velocity.z * velocity.z);

      if (speed > 0.1) {
        const forwardVelocity = velocity.x * forwardX + velocity.z * forwardZ;
        const steerDirection = forwardVelocity >= 0 ? 1 : -1;

        const wheelbase = 1.8;
        const maxSteeringAngle = 0.6;
        const minSteeringAngle = 0.15;
        const speedRatio = Math.min(speed / 12, 1);
        const steeringAngle = maxSteeringAngle - (maxSteeringAngle - minSteeringAngle) * speedRatio;
        const effectiveSteering = turn * steeringAngle;
        const turnRadius = wheelbase / Math.tan(Math.abs(effectiveSteering));
        const angularVelocity = (speed / turnRadius) * Math.sign(turn) * steerDirection;

        carBody.setAngvel({ x: 0, y: angularVelocity, z: 0 }, true);
        steerAngle = turn * 0.3;
      }
    } else {
      steerAngle *= 0.8;
    }
    this.carSteerAngles.set(playerId, steerAngle);

    // Speed limit
    const maxSpeed = boost ? 18 : 12;
    const vel = carBody.linvel();
    const currentSpeed = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
    if (currentSpeed > maxSpeed) {
      const scale = maxSpeed / currentSpeed;
      carBody.setLinvel({ x: vel.x * scale, y: vel.y, z: vel.z * scale }, true);
    }

    // Update wheel rotation
    const wheelRotation = this.carWheelRotations.get(playerId) || 0;
    this.carWheelRotations.set(playerId, wheelRotation + currentSpeed * (1 / 60) * 2);
  }

  jump(playerId: string, force: number = 8): void {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return;

    const vel = carBody.linvel();
    if (Math.abs(vel.y) < 1) {
      carBody.applyImpulse({ x: 0, y: force, z: 0 }, true);
    }
  }

  setShield(playerId: string, hasShield: boolean): void {
    this.carShields.set(playerId, hasShield);
  }

  step(): void {
    if (!this.world) return;
    this.world.timestep = 1 / 60;
    this.world.step();
  }

  getCarState(playerId: string): CarNetState | null {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return null;

    const pos = carBody.translation();
    const rot = carBody.rotation();
    const vel = carBody.linvel();
    const angle = 2 * Math.atan2(rot.y, rot.w);
    const speed = Math.sqrt(vel.x * vel.x + vel.z * vel.z);

    return {
      playerId,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      rotation: angle,
      velocityX: vel.x,
      velocityY: vel.y,
      velocityZ: vel.z,
      speed,
      steerAngle: this.carSteerAngles.get(playerId) || 0,
      wheelRotation: this.carWheelRotations.get(playerId) || 0,
      hasShield: this.carShields.get(playerId) || false,
    };
  }

  getAllCarStates(): CarNetState[] {
    const states: CarNetState[] = [];
    for (const playerId of this.carBodies.keys()) {
      const state = this.getCarState(playerId);
      if (state) {
        states.push(state);
      }
    }
    return states;
  }

  resetCar(playerId: string, x: number, y: number, z: number, rotation: number = 0): void {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) {
      this.createCar(playerId, x, y, z);
      return;
    }

    carBody.setTranslation({ x, y, z }, true);
    carBody.setRotation({ x: 0, y: Math.sin(rotation / 2), z: 0, w: Math.cos(rotation / 2) }, true);
    carBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    carBody.setAngvel({ x: 0, y: 0, z: 0 }, true);

    this.carSteerAngles.set(playerId, 0);
    this.carWheelRotations.set(playerId, 0);
  }

  getCarPosition(playerId: string): Vec3 | null {
    const carBody = this.carBodies.get(playerId);
    if (!carBody) return null;
    const pos = carBody.translation();
    return [pos.x, pos.y, pos.z];
  }

  // Check if car is within a checkpoint area
  isCarInCheckpoint(playerId: string, checkpoint: Checkpoint): boolean {
    const pos = this.getCarPosition(playerId);
    if (!pos) return false;

    const dx = pos[0] - checkpoint.x;
    const dz = pos[2] - checkpoint.z;
    const halfWidth = checkpoint.width / 2;

    // Simple rectangular check
    return Math.abs(dx) < halfWidth && Math.abs(dz) < 2;
  }

  cleanup(): void {
    this.world = null;
    this.carBodies.clear();
    this.carColliders.clear();
    this.groundCollider = null;
    this.obstacleColliders = [];
    this.rampColliders = [];
    this.carSteerAngles.clear();
    this.carWheelRotations.clear();
    this.carShields.clear();
    this.initialized = false;
  }
}
