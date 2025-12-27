// Camera Controller - Orbit mode for menu, Follow mode for gameplay

import type { Vec3, CarLike } from './types';

type CameraMode = 'orbit' | 'follow';

export class Camera {
  // Orbit mode settings (menu)
  private orbitDistance: number = 5;
  private minDistance: number = 2;
  private maxDistance: number = 15;
  private orbitTheta: number = Math.PI / 4;
  private orbitPhi: number = Math.PI / 4;
  private orbitTarget: Vec3 = [0, 0.5, 0];
  
  // Follow mode settings (gameplay)
  private followDistance: number = 6;
  private followHeight: number = 3;
  private followSmoothness: number = 5;
  
  // Current interpolated values for smooth follow
  private currentPosition: Vec3 = [0, 5, -6];
  private currentLookAt: Vec3 = [0, 0.5, 0];
  
  // Interaction state
  private isDragging: boolean = false;
  private lastX: number = 0;
  private lastY: number = 0;
  
  // Mode
  private mode: CameraMode = 'orbit';
  private autoRotate: boolean = true;
  private autoRotateSpeed: number = 0.2;
  private followTarget: CarLike | null = null;

  setMode(mode: CameraMode, car: CarLike | null = null): void {
    console.log('[Camera] setMode called with mode:', mode, 'car:', car ? 'provided' : 'null');
    this.mode = mode;
    if (mode === 'orbit') {
      this.autoRotate = true;
      this.followTarget = null;
    } else if (mode === 'follow' && car) {
      // Store the car reference
      this.followTarget = car;

      // Initialize camera position immediately when switching to follow mode
      const carPos = car.getPosition();
      const carRot = car.getRotation();

      // Set initial position behind car
      const behindX = carPos[0] - Math.sin(carRot) * this.followDistance;
      const behindZ = carPos[2] - Math.cos(carRot) * this.followDistance;
      this.currentPosition = [behindX, carPos[1] + this.followHeight, behindZ];

      // Set initial look-at ahead of car
      const lookAhead = 2;
      const lookAtX = carPos[0] + Math.sin(carRot) * lookAhead;
      const lookAtZ = carPos[2] + Math.cos(carRot) * lookAhead;
      this.currentLookAt = [lookAtX, carPos[1] + 0.5, lookAtZ];
    }
  }

  getPosition(): Vec3 {
    if (this.mode === 'orbit') {
      const x = this.orbitTarget[0] + this.orbitDistance * Math.sin(this.orbitTheta) * Math.cos(this.orbitPhi);
      const y = this.orbitTarget[1] + this.orbitDistance * Math.sin(this.orbitPhi);
      const z = this.orbitTarget[2] + this.orbitDistance * Math.cos(this.orbitTheta) * Math.cos(this.orbitPhi);
      return [x, y, z];
    }
    return this.currentPosition;
  }

  getMode(): CameraMode {
    return this.mode;
  }

  getTarget(): Vec3 {
    if (this.mode === 'orbit') {
      return this.orbitTarget;
    }
    return this.currentLookAt;
  }

  update(deltaTime: number, car: CarLike | null = null): void {
    if (this.mode === 'orbit') {
      // Auto-rotate in menu
      if (this.autoRotate && !this.isDragging) {
        this.orbitTheta += this.autoRotateSpeed * deltaTime;
      }
    } else if (this.mode === 'follow') {
      // Use provided car or fall back to stored target
      const targetCar = car || this.followTarget;

      if (!targetCar) {
        // Car not available yet, keep current position
        return;
      }

      // Follow car from behind
      const carPos = targetCar.getPosition();
      const carRot = targetCar.getRotation();

      // Calculate desired camera position (behind and above car)
      const behindX = carPos[0] - Math.sin(carRot) * this.followDistance;
      const behindZ = carPos[2] - Math.cos(carRot) * this.followDistance;
      const targetPos: Vec3 = [behindX, carPos[1] + this.followHeight, behindZ];

      // Look slightly ahead of the car
      const lookAhead = 2;
      const lookAtX = carPos[0] + Math.sin(carRot) * lookAhead;
      const lookAtZ = carPos[2] + Math.cos(carRot) * lookAhead;
      const targetLookAt: Vec3 = [lookAtX, carPos[1] + 0.5, lookAtZ];

      // Debug logging occasionally
      if (Math.random() < 0.02) {
        console.log('[Camera] Following car at:', carPos[0].toFixed(2), carPos[1].toFixed(2), carPos[2].toFixed(2), 'rot:', carRot.toFixed(2));
        console.log('[Camera] Target camera pos:', targetPos[0].toFixed(2), targetPos[1].toFixed(2), targetPos[2].toFixed(2));
        console.log('[Camera] Current camera pos:', this.currentPosition[0].toFixed(2), this.currentPosition[1].toFixed(2), this.currentPosition[2].toFixed(2));
      }

      // TEMP: Snap directly to target position for debugging (bypasses smoothing)
      // This helps verify if smoothing is causing issues
      this.currentPosition[0] = targetPos[0];
      this.currentPosition[1] = targetPos[1];
      this.currentPosition[2] = targetPos[2];

      this.currentLookAt[0] = targetLookAt[0];
      this.currentLookAt[1] = targetLookAt[1];
      this.currentLookAt[2] = targetLookAt[2];
    }
  }

  private onMouseDown(x: number, y: number): void {
    if (this.mode !== 'orbit') return;
    this.isDragging = true;
    this.lastX = x;
    this.lastY = y;
    this.autoRotate = false;
  }

  private onMouseMove(x: number, y: number): void {
    if (this.mode !== 'orbit' || !this.isDragging) return;
    
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    
    this.orbitTheta -= dx * 0.01;
    this.orbitPhi += dy * 0.01;
    
    // Clamp phi to prevent flipping
    this.orbitPhi = Math.max(0.1, Math.min(Math.PI / 2 - 0.1, this.orbitPhi));
    
    this.lastX = x;
    this.lastY = y;
  }

  private onMouseUp(): void {
    this.isDragging = false;
    // Resume auto-rotate after a delay
    setTimeout(() => {
      if (!this.isDragging && this.mode === 'orbit') {
        this.autoRotate = true;
      }
    }, 3000);
  }

  private onWheel(delta: number): void {
    if (this.mode !== 'orbit') return;
    this.orbitDistance += delta * 0.01;
    this.orbitDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.orbitDistance));
  }

  setupEventListeners(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('mousedown', (e) => {
      this.onMouseDown(e.clientX, e.clientY);
    });

    canvas.addEventListener('mousemove', (e) => {
      this.onMouseMove(e.clientX, e.clientY);
    });

    canvas.addEventListener('mouseup', () => {
      this.onMouseUp();
    });

    canvas.addEventListener('mouseleave', () => {
      this.onMouseUp();
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.onWheel(e.deltaY);
    }, { passive: false });

    // Touch support
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        this.onMouseDown(e.touches[0].clientX, e.touches[0].clientY);
      }
    });

    canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1) {
        e.preventDefault();
        this.onMouseMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });

    canvas.addEventListener('touchend', () => {
      this.onMouseUp();
    });
  }
}

