// WebGPU Renderer for LEGO Supersonic RC

import { shaderCode, groundShaderCode } from './shaders';
import {
  createLegoSupersonicRC, createGroundPlane, createMap,
  createBrickCollectible, createPowerupOrb, createRamp, createCheckpoint
} from './geometry';
import { Camera } from './camera';
import { GameStates, GameStateManager } from './gameState';
import type { MapConfig, GeometryData, Ramp, Obstacle } from './types';
import type { Car } from './car';
import type { InputManager } from './input';
import type { UIManager } from './ui';
import type { EditorManager } from './editor/EditorManager';
import { PhysicsWorld } from './physics';
import {
  createMat4, identity, perspective, lookAt, multiply, invert, transpose, rotateY, translate
} from './math';
import type { Mat4, Vec3 } from './types';
import { networkManager } from './network';

export class Renderer {
  private canvas: HTMLCanvasElement;
  private device: GPUDevice | null = null;
  private context: GPUCanvasContext | null = null;
  private format: GPUTextureFormat = 'bgra8unorm';
  private camera: Camera;
  private lastTime: number = 0;
  private time: number = 0;
  
  // Game references (set externally)
  private gameState: GameStateManager | null = null;
  private car: Car | null = null; // Single car (legacy)
  private cars: Car[] = []; // Array of cars (currently single player)
  private ui: UIManager | null = null;
  private inputManager: InputManager | null = null;
  private editorManager: EditorManager | null = null;
  
  // Current map geometry
  private currentMapGeometry: GeometryData | null = null;

  // Current map collision data
  private currentRamps: Ramp[] = [];
  private currentObstacles: Obstacle[] = [];

  // Physics engine
  private physicsWorld: PhysicsWorld | null = null;
  private physicsInitialized: boolean = false;

  
  // Dynamic object buffers
  private collectiblesBuffer: GPUBuffer | null = null;
  private collectiblesCount: number = 0;
  private powerupsBuffer: GPUBuffer | null = null;
  private powerupsCount: number = 0;
  private mapObjectsBuffer: GPUBuffer | null = null; // Ramps, checkpoints, etc.
  private mapObjectsCount: number = 0;
  
  // Geometry
  private carGeometry!: GeometryData;
  private groundGeometry!: GeometryData;
  
  // Buffers
  private carVertexBuffer!: GPUBuffer;
  private carVertexCount: number = 0;
  private groundVertexBuffer!: GPUBuffer;
  private groundVertexCount: number = 0;
  private groundUniformBuffer!: GPUBuffer;
  // Multiple car uniform buffers to avoid WebGPU buffer overwrite issue
  private carUniformBuffers: GPUBuffer[] = [];
  private carBindGroups: GPUBindGroup[] = [];
  private static readonly MAX_CARS = 4;

  // Pipelines
  private carPipeline!: GPURenderPipeline;
  private groundPipeline!: GPURenderPipeline;
  private bindGroupLayout!: GPUBindGroupLayout;
  private groundBindGroup!: GPUBindGroup;
  
  // Depth texture
  private depthTexture!: GPUTexture;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.camera = new Camera();
  }

  async init(): Promise<boolean> {
    // Check WebGPU support
    if (!navigator.gpu) {
      throw new Error('WebGPU is not supported in this browser. Try Chrome 113+ or Edge 113+.');
    }

    // Request adapter
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error('Failed to get GPU adapter. Your GPU may not support WebGPU.');
    }

    // Request device
    this.device = await adapter.requestDevice();
    
    // Configure canvas context
    const context = this.canvas.getContext('webgpu');
    if (!context) {
      throw new Error('Failed to get WebGPU context');
    }
    this.context = context;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    
    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'premultiplied',
    });

    // Create depth texture
    this.createDepthTexture();

    // Create geometry
    this.carGeometry = createLegoSupersonicRC();
    this.groundGeometry = createGroundPlane();

    // Create buffers
    this.createBuffers();

    // Create pipeline
    this.createPipeline();

    // Setup camera controls
    this.camera.setupEventListeners(this.canvas);

    // Handle resize
    window.addEventListener('resize', () => this.resize());
    this.resize();

    // Initialize physics engine (async, continues in background)
    this.initPhysics();

    return true;
  }

  private async initPhysics(): Promise<void> {
    try {
      this.physicsWorld = new PhysicsWorld();
      await this.physicsWorld.init();
      this.physicsInitialized = true;
      console.log('Rapier physics initialized');

      // If game is already playing, connect physics now
      if (this.gameState && this.gameState.getState() === GameStates.PLAYING) {
        this.connectPhysicsToCars();
      }
    } catch (error) {
      console.warn('Failed to initialize Rapier physics, using fallback:', error);
      this.physicsWorld = null;
      this.physicsInitialized = false;
    }
  }

  private connectPhysicsToCars(): void {
    if (!this.physicsWorld || !this.physicsInitialized) return;

    const map = this.gameState?.getSelectedMap();
    const spawn = map?.spawnPoint || [0, 0, 0];

    // Create physics car for player 1
    this.physicsWorld.createCar('player1', spawn[0], 0.5, spawn[2]);

    // Connect car to physics
    if (this.cars[0]) {
      // Set initial position to match physics car position
      this.cars[0].x = spawn[0];
      this.cars[0].y = 0.5;
      this.cars[0].z = spawn[2];
      this.cars[0].setPhysicsWorld(this.physicsWorld, 'player1');
      console.log(`Car connected to physics as player1 at (${this.cars[0].x}, ${this.cars[0].y}, ${this.cars[0].z})`);
    } else {
      console.warn('Car not found in cars array!');
    }

    // Update environment if map is loaded
    if (this.currentRamps.length > 0 || this.currentObstacles.length > 0) {
      const mapSize = map?.size || 40;
      this.physicsWorld.setEnvironment(this.currentRamps, this.currentObstacles, mapSize, map || undefined);
    }
    
    // Debug: verify physics is ready
    console.log(`connectPhysicsToCars complete: physicsWorld=${!!this.physicsWorld}, physicsInitialized=${this.physicsInitialized}`);
  }

  setGameState(gameState: GameStateManager): void {
    this.gameState = gameState;
    
    // Listen for state changes to update camera mode and map
    gameState.onStateChange((oldState, newState) => {
      if (newState === GameStates.PLAYING || newState === GameStates.MULTIPLAYER_PLAYING) {
        // Load the selected map first
        const map = gameState.getSelectedMap();
        if (map) {
          this.loadMap(map);
        }

        // Then set camera to follow mode with car reference
        const carToFollow = this.cars.length > 0 ? this.cars[0] : this.car;
        if (carToFollow) {
          this.camera.setMode('follow', carToFollow);
        }

        // Initialize physics for car (only in single player - server handles multiplayer physics)
        if (newState === GameStates.PLAYING) {
          this.connectPhysicsToCars();
        }
      } else if (newState === GameStates.EDITOR) {
        // Load editor ground
        const editorMap = gameState.getEditingMap();
        if (editorMap) {
          this.loadMap(editorMap);
        } else {
          // Create default editor ground
          const defaultEditorMap: MapConfig = {
            id: 'editor-default',
            name: 'Editor',
            description: '',
            type: 'freeRoam',
            size: 40,
            spawnPoint: [0, 0, 0],
            color: [0.15, 0.4, 0.15],
          };
          this.loadMap(defaultEditorMap);
        }
        this.camera.setMode('orbit');
      } else {
        this.camera.setMode('orbit');
        // Reset to small ground for menu
        this.resetToMenuGround();
      }
    });
  }

  setCar(car: Car): void {
    this.car = car;
    // For backward compatibility, also set as first car
    if (this.cars.length === 0) {
      this.cars = [car];
    }
  }
  
  setCars(cars: Car[]): void {
    this.cars = cars;
    // Use first car if available
    if (cars.length > 0) {
      this.car = cars[0];
    }
  }
  
  setInputManager(inputManager: InputManager): void {
    this.inputManager = inputManager;
  }

  setUI(ui: UIManager): void {
    this.ui = ui;
  }

  setEditorManager(editorManager: EditorManager): void {
    this.editorManager = editorManager;
  }

  getDevice(): GPUDevice | null {
    return this.device;
  }

  loadMap(mapConfig: MapConfig): void {
    if (!this.device) return;

    // Store collision data for physics
    this.currentRamps = mapConfig.ramps || [];
    this.currentObstacles = mapConfig.obstacles || [];

    // Update Rapier physics environment
    if (this.physicsWorld && this.physicsInitialized) {
      this.physicsWorld.setEnvironment(this.currentRamps, this.currentObstacles, mapConfig.size, mapConfig);
    }

    // Create new map geometry
    this.currentMapGeometry = createMap(mapConfig);
    
    // Update ground buffer
    const groundVertexData = this.interleaveVertexData(this.currentMapGeometry);
    
    // Recreate buffer if size changed
    if (groundVertexData.byteLength > this.groundVertexBuffer.size) {
      this.groundVertexBuffer.destroy();
      this.groundVertexBuffer = this.device.createBuffer({
        size: groundVertexData.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
    }
    
    this.device.queue.writeBuffer(this.groundVertexBuffer, 0, groundVertexData.buffer, groundVertexData.byteOffset, groundVertexData.byteLength);
    this.groundVertexCount = this.currentMapGeometry.vertexCount;
    
    // Create map objects (ramps, checkpoints, etc.)
    this.createMapObjects(mapConfig);
    
    // Reset car position
    if (this.car) {
      this.car.reset();
      // Set spawn point if specified
      if (mapConfig.spawnPoint) {
        this.car.x = mapConfig.spawnPoint[0];
        this.car.z = mapConfig.spawnPoint[2];
      }
    }
  }
  
  private createMapObjects(mapConfig: MapConfig): void {
    if (!this.device || !this.mapObjectsBuffer) return;
    
    // Combine ramps, checkpoints, etc. into one buffer
    const allObjects: GeometryData[] = [];
    
    // Add ramps
    if (mapConfig.ramps) {
      mapConfig.ramps.forEach(ramp => {
        const rampGeo = createRamp(ramp.x, ramp.z, ramp.width, ramp.height, ramp.angle);
        allObjects.push(rampGeo);
      });
    }
    
    // Add checkpoints (for track mode)
    if (mapConfig.checkpoints) {
      mapConfig.checkpoints.forEach(checkpoint => {
        const checkpointGeo = createCheckpoint(checkpoint.x, checkpoint.z, checkpoint.width);
        allObjects.push(checkpointGeo);
      });
    }
    
    // Add shortcuts as ramps
    if (mapConfig.shortcuts) {
      mapConfig.shortcuts.forEach(shortcut => {
        const rampGeo = createRamp(shortcut.x, shortcut.z, shortcut.width, shortcut.height, 0);
        allObjects.push(rampGeo);
      });
    }
    
    // Combine all geometries
    if (allObjects.length > 0) {
      const combined = this.combineGeometries(allObjects);
      const vertexData = this.interleaveVertexData(combined);
      
      if (vertexData.byteLength > this.mapObjectsBuffer.size) {
        this.mapObjectsBuffer.destroy();
        this.mapObjectsBuffer = this.device.createBuffer({
          size: vertexData.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      
      this.device.queue.writeBuffer(this.mapObjectsBuffer, 0, vertexData.buffer, vertexData.byteOffset, vertexData.byteLength);
      this.mapObjectsCount = combined.vertexCount;
    } else {
      this.mapObjectsCount = 0;
    }
  }
  
  private combineGeometries(geometries: GeometryData[]): GeometryData {
    const combined: { positions: number[]; normals: number[]; colors: number[]; vertexCount: number } = {
      positions: [],
      normals: [],
      colors: [],
      vertexCount: 0,
    };
    
    geometries.forEach(geo => {
      combined.positions.push(...Array.from(geo.positions));
      combined.normals.push(...Array.from(geo.normals));
      combined.colors.push(...Array.from(geo.colors));
      combined.vertexCount += geo.vertexCount;
    });
    
    return {
      positions: new Float32Array(combined.positions),
      normals: new Float32Array(combined.normals),
      colors: new Float32Array(combined.colors),
      vertexCount: combined.vertexCount,
    };
  }
  
  private updateDynamicObjects(): void {
    if (!this.gameState || !this.device || !this.collectiblesBuffer || !this.powerupsBuffer) return;
    
    const collectibles = this.gameState.collectibles;
    const powerups = this.gameState.powerups;
    
    // Update collectibles geometry
    const activeBricks = collectibles.getBricks();
    if (activeBricks.length > 0) {
      const brickGeometries = activeBricks.map(brick => {
        return createBrickCollectible(brick.x, brick.y, brick.z, brick.type);
      });
      const combinedBricks = this.combineGeometries(brickGeometries);
      const brickData = this.interleaveVertexData(combinedBricks);
      
      if (brickData.byteLength > this.collectiblesBuffer.size) {
        this.collectiblesBuffer.destroy();
        this.collectiblesBuffer = this.device.createBuffer({
          size: brickData.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      
      this.device.queue.writeBuffer(this.collectiblesBuffer, 0, brickData.buffer, brickData.byteOffset, brickData.byteLength);
      this.collectiblesCount = combinedBricks.vertexCount;
    } else {
      this.collectiblesCount = 0;
    }
    
    // Update powerups geometry
    const activePowerups = powerups.getPowerups();
    if (activePowerups.length > 0) {
      const powerupGeometries = activePowerups.map(powerup => {
        return createPowerupOrb(powerup.x, powerup.y, powerup.z, powerup.type);
      });
      const combinedPowerups = this.combineGeometries(powerupGeometries);
      const powerupData = this.interleaveVertexData(combinedPowerups);
      
      if (powerupData.byteLength > this.powerupsBuffer.size) {
        this.powerupsBuffer.destroy();
        this.powerupsBuffer = this.device.createBuffer({
          size: powerupData.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      
      this.device.queue.writeBuffer(this.powerupsBuffer, 0, powerupData.buffer, powerupData.byteOffset, powerupData.byteLength);
      this.powerupsCount = combinedPowerups.vertexCount;
    } else {
      this.powerupsCount = 0;
    }
  }

  private resetToMenuGround(): void {
    if (!this.device) return;
    const groundVertexData = this.interleaveVertexData(this.groundGeometry);
    this.device.queue.writeBuffer(this.groundVertexBuffer, 0, groundVertexData.buffer, groundVertexData.byteOffset, groundVertexData.byteLength);
    this.groundVertexCount = this.groundGeometry.vertexCount;
  }

  private createDepthTexture(): void {
    if (!this.device) return;
    const size = {
      width: this.canvas.width || window.innerWidth * devicePixelRatio,
      height: this.canvas.height || window.innerHeight * devicePixelRatio,
    };
    
    this.depthTexture = this.device.createTexture({
      size,
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }

  private createBuffers(): void {
    if (!this.device) return;
    
    // Car vertex buffer
    const carVertexData = this.interleaveVertexData(this.carGeometry);
    this.carVertexBuffer = this.device.createBuffer({
      size: carVertexData.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.carVertexBuffer, 0, carVertexData.buffer, carVertexData.byteOffset, carVertexData.byteLength);
    this.carVertexCount = this.carGeometry.vertexCount;

    // Ground vertex buffer (allocate extra space for maps)
    const groundVertexData = this.interleaveVertexData(this.groundGeometry);
    this.groundVertexBuffer = this.device.createBuffer({
      size: Math.max(groundVertexData.byteLength, 1024 * 1024), // 1MB max
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.groundVertexBuffer, 0, groundVertexData.buffer, groundVertexData.byteOffset, groundVertexData.byteLength);
    this.groundVertexCount = this.groundGeometry.vertexCount;

    // Separate uniform buffers for ground and car (256 bytes aligned)
    this.groundUniformBuffer = this.device.createBuffer({
      size: 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Create multiple car uniform buffers to avoid WebGPU buffer overwrite issue
    // Each car needs its own buffer since writeBuffer updates are batched
    this.carUniformBuffers = [];
    for (let i = 0; i < Renderer.MAX_CARS; i++) {
      this.carUniformBuffers.push(this.device.createBuffer({
        size: 256,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      }));
    }
    
    // Dynamic object buffers (will be resized as needed)
    this.collectiblesBuffer = this.device.createBuffer({
      size: 1024 * 1024, // 1MB initial
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    
    this.powerupsBuffer = this.device.createBuffer({
      size: 512 * 1024, // 512KB initial
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    
    this.mapObjectsBuffer = this.device.createBuffer({
      size: 512 * 1024, // 512KB initial
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
  }

  private interleaveVertexData(geometry: GeometryData): Float32Array {
    const { positions, normals, colors, vertexCount } = geometry;
    const data = new Float32Array(vertexCount * 9); // 3 pos + 3 normal + 3 color
    
    for (let i = 0; i < vertexCount; i++) {
      const offset = i * 9;
      data[offset + 0] = positions[i * 3 + 0];
      data[offset + 1] = positions[i * 3 + 1];
      data[offset + 2] = positions[i * 3 + 2];
      data[offset + 3] = normals[i * 3 + 0];
      data[offset + 4] = normals[i * 3 + 1];
      data[offset + 5] = normals[i * 3 + 2];
      data[offset + 6] = colors[i * 3 + 0];
      data[offset + 7] = colors[i * 3 + 1];
      data[offset + 8] = colors[i * 3 + 2];
    }
    
    return data;
  }

  private createPipeline(): void {
    if (!this.device) return;
    
    const vertexBufferLayout: GPUVertexBufferLayout = {
      arrayStride: 36, // 9 floats * 4 bytes
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },  // position
        { shaderLocation: 1, offset: 12, format: 'float32x3' }, // normal
        { shaderLocation: 2, offset: 24, format: 'float32x3' }, // color
      ],
    };

    // Car shader module
    const carShaderModule = this.device.createShaderModule({
      code: shaderCode,
    });

    // Ground shader module
    const groundShaderModule = this.device.createShaderModule({
      code: groundShaderCode,
    });

    // Bind group layout
    this.bindGroupLayout = this.device.createBindGroupLayout({
      entries: [{
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: { type: 'uniform' },
      }],
    });

    const pipelineLayout = this.device.createPipelineLayout({
      bindGroupLayouts: [this.bindGroupLayout],
    });

    // Car pipeline
    this.carPipeline = this.device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: {
        module: carShaderModule,
        entryPoint: 'vertexMain',
        buffers: [vertexBufferLayout],
      },
      fragment: {
        module: carShaderModule,
        entryPoint: 'fragmentMain',
        targets: [{ format: this.format }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'back',
      },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    });

    // Ground pipeline (with blending for fade effect)
    this.groundPipeline = this.device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: {
        module: groundShaderModule,
        entryPoint: 'vertexMain',
        buffers: [vertexBufferLayout],
      },
      fragment: {
        module: groundShaderModule,
        entryPoint: 'fragmentMain',
        targets: [{
          format: this.format,
          blend: {
            color: {
              srcFactor: 'src-alpha',
              dstFactor: 'one-minus-src-alpha',
              operation: 'add',
            },
            alpha: {
              srcFactor: 'one',
              dstFactor: 'one-minus-src-alpha',
              operation: 'add',
            },
          },
        }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'none',
      },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    });

    // Separate bind groups for ground and cars
    this.groundBindGroup = this.device.createBindGroup({
      layout: this.bindGroupLayout,
      entries: [{
        binding: 0,
        resource: { buffer: this.groundUniformBuffer },
      }],
    });

    // Create bind groups for each car uniform buffer
    this.carBindGroups = [];
    for (let i = 0; i < Renderer.MAX_CARS; i++) {
      this.carBindGroups.push(this.device.createBindGroup({
        layout: this.bindGroupLayout,
        entries: [{
          binding: 0,
          resource: { buffer: this.carUniformBuffers[i] },
        }],
      }));
    }
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.floor(window.innerWidth * dpr);
    const height = Math.floor(window.innerHeight * dpr);
    
    this.canvas.width = width;
    this.canvas.height = height;
    
    this.createDepthTexture();
  }

  private updateUniforms(modelMatrix: Mat4, uniformBuffer: GPUBuffer, camera: Camera | null = null, viewportWidth: number | null = null, viewportHeight: number | null = null): void {
    if (!this.device) return;
    
    const cam = camera || this.camera;
    const width = viewportWidth || this.canvas.width;
    const height = viewportHeight || this.canvas.height;
    const aspect = width / height;
    const cameraPos = cam.getPosition();
    const cameraTarget = cam.getTarget();
    
    // Matrices
    const projectionMatrix = createMat4();
    perspective(projectionMatrix, Math.PI / 4, aspect, 0.1, 200);
    
    const viewMatrix = createMat4();
    lookAt(viewMatrix, cameraPos, cameraTarget, [0, 1, 0]);
    
    const viewProjectionMatrix = createMat4();
    multiply(viewProjectionMatrix, projectionMatrix, viewMatrix);
    
    const normalMatrix = createMat4();
    const inverted = invert(normalMatrix, modelMatrix);
    if (inverted) {
      transpose(normalMatrix, normalMatrix);
    }
    
    // Light position (orbiting slightly)
    const lightAngle = this.time * 0.5;
    const lightPos: Vec3 = [
      Math.sin(lightAngle) * 10,
      15,
      Math.cos(lightAngle) * 10
    ];
    
    // Pack uniforms
    const uniformData = new Float32Array(64); // 256 bytes / 4
    uniformData.set(viewProjectionMatrix, 0);  // 16 floats
    uniformData.set(modelMatrix, 16);          // 16 floats
    uniformData.set(normalMatrix, 32);         // 16 floats
    uniformData.set(lightPos, 48);             // 3 floats
    uniformData[51] = 0; // padding
    uniformData.set(cameraPos, 52);            // 3 floats
    uniformData[55] = this.time;               // time
    
    this.device.queue.writeBuffer(uniformBuffer, 0, uniformData.buffer, uniformData.byteOffset, uniformData.byteLength);
  }

  private render(timestamp: number): void {
    if (!this.device || !this.context) return;
    
    const deltaTime = Math.min((timestamp - this.lastTime) / 1000, 0.1); // Cap at 100ms
    this.lastTime = timestamp;
    this.time += deltaTime;
    
    // Check if in editor mode
    const isEditor = this.gameState && this.gameState.getState() === GameStates.EDITOR;
    if (isEditor && this.editorManager) {
      this.renderEditor();
      requestAnimationFrame((t) => this.render(t));
      return;
    }
    
    // Update game logic if playing (not paused)
    const currentState = this.gameState?.getState();
    const isPlaying = currentState === GameStates.PLAYING || currentState === GameStates.MULTIPLAYER_PLAYING;
    const isPaused = currentState === GameStates.PAUSED;
    const isMultiplayer = currentState === GameStates.MULTIPLAYER_PLAYING;
    // In multiplayer, use all cars; in single player, just use the main car
    const activeCars = isMultiplayer ? this.cars : (this.car ? [this.car] : []);

    // Skip game updates when paused, but continue rendering
    if (isPlaying && !isPaused && activeCars.length > 0 && this.gameState) {
      // Update collectibles and powerups
      const collectibles = this.gameState.collectibles;
      const powerups = this.gameState.powerups;

      collectibles.update(deltaTime);
      powerups.update(deltaTime);

      // Update dynamic object geometry
      this.updateDynamicObjects();

      // In multiplayer, only handle input for local player (first car)
      // In single player, handle input for the main car
      const localCar = activeCars[0];
      if (localCar && this.inputManager) {
        const inputState = this.inputManager.getInputState('player1');
        localCar.setInputState(inputState);

        // In multiplayer mode, send input to server
        if (isMultiplayer) {
          networkManager.sendInput(inputState);
        }
      }

      // Update each car
      activeCars.forEach((car, index) => {
        // In multiplayer, only update the local player's car (index 0)
        // Remote cars are controlled by network sync only
        const isLocalCar = index === 0;

        if (!isMultiplayer || isLocalCar) {
          // Set environment collision data
          car.setEnvironment(this.currentRamps, this.currentObstacles);

          // Check collisions for this car (only local player in multiplayer)
          const carPos = car.getPosition();
          collectibles.checkCollision(carPos[0], carPos[1], carPos[2]);
          powerups.checkCollision(carPos[0], carPos[1], carPos[2]);

          // Check checkpoint collisions (track mode)
          if (this.gameState) {
            const map = this.gameState.getSelectedMap();
            if (map?.type === 'track' && map.checkpoints) {
              map.checkpoints.forEach((checkpoint, checkpointIndex) => {
                const dx = checkpoint.x - carPos[0];
                const dz = checkpoint.z - carPos[2];
                const dist = Math.sqrt(dx * dx + dz * dz);
                if (dist < checkpoint.width / 2) {
                  this.gameState!.checkCheckpoint(checkpointIndex);
                }
              });

              // Update checkpoint arrow
              if (this.ui) {
                const trackInfo = this.gameState.getTrackInfo();
                if (trackInfo && trackInfo.currentCheckpoint < map.checkpoints.length) {
                  const nextCheckpoint = map.checkpoints[trackInfo.currentCheckpoint];
                  this.ui.updateCheckpointArrow(carPos, nextCheckpoint);
                } else {
                  this.ui.updateCheckpointArrow(carPos, null);
                }
              }
            }
          }

          // Update car with active effects (shared powerups for now)
          // Jump is handled in physics sync section
          // In multiplayer, skip update for local car too - server handles physics
          if (!isMultiplayer) {
            const activeEffects = powerups.getActiveEffects();
            car.update(deltaTime, activeEffects);
          }
        }
      });

      // Step physics simulation and sync car states (only in single player mode)
      // In multiplayer, the server is authoritative and sends game state updates
      if (!isMultiplayer && this.physicsWorld && this.physicsInitialized) {
        // Step physics
        this.physicsWorld.step(deltaTime);

        // Sync car from physics
        activeCars.forEach((car) => {
          // Apply jump powerup if active
          if (powerups.hasEffect('jump') && this.physicsWorld) {
            this.physicsWorld.jump('player1', 8);
          }

          // Sync car state from physics
          if (this.physicsWorld) {
            const carState = this.physicsWorld.getCarState('player1');
            if (carState) {
              car.syncFromPhysics(carState);
            } else {
              console.warn(`No physics state for player1`);
            }
          }
        });
      } else if (!isMultiplayer) {
        console.warn('Physics not ready for sync');
      }

      // Boundary collision (respect shield) - only for fallback physics
      activeCars.forEach((car) => {
        const map = this.gameState?.getSelectedMap();
        const mapSize = map?.size || 40;
        const boundary = mapSize - 2;
        if (!car.hasShield && !this.physicsInitialized) {
          car.x = Math.max(-boundary, Math.min(boundary, car.x));
          car.z = Math.max(-boundary, Math.min(boundary, car.z));
        }
      });

      // Update HUD
      if (this.ui) {
        const firstCar = activeCars[0];
        const trackInfo = this.gameState.getTrackInfo();
        this.ui.updateHUD(
          firstCar.speed,
          collectibles.getCollectedCount(),
          collectibles.getBuildProgress() * 100,
          powerups.getActiveEffects(),
          trackInfo
        );
      }
    }
    
    // Update camera - follow the first car (local player)
    const carToFollow = this.cars.length > 0 ? this.cars[0] : this.car;
    this.camera.update(deltaTime, carToFollow);

    // Debug camera and car positions
    if (isMultiplayer && Math.random() < 0.02) {
      const camPos = this.camera.getPosition();
      const camTarget = this.camera.getTarget();
      const camMode = this.camera.getMode();
      if (carToFollow) {
        const carPos = carToFollow.getPosition();
        const carRot = carToFollow.getRotation();
        console.log('[Renderer] Camera debug:');
        console.log('  Camera mode:', camMode);
        console.log('  Camera pos:', camPos[0].toFixed(2), camPos[1].toFixed(2), camPos[2].toFixed(2));
        console.log('  Camera target:', camTarget[0].toFixed(2), camTarget[1].toFixed(2), camTarget[2].toFixed(2));
        console.log('  Car (followed) pos:', carPos[0].toFixed(2), carPos[1].toFixed(2), carPos[2].toFixed(2), 'rot:', carRot.toFixed(2));
        // Distance from camera to car
        const dx = carPos[0] - camPos[0];
        const dy = carPos[1] - camPos[1];
        const dz = carPos[2] - camPos[2];
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
        console.log('  Distance camera->car:', dist.toFixed(2));
      }
    }

    // Ground uses identity matrix
    const groundModelMatrix = createMat4();
    identity(groundModelMatrix);
    
    // Get current texture
    const textureView = this.context.getCurrentTexture().createView();
    
    // Create command encoder
    const commandEncoder = this.device.createCommandEncoder();
    
    // Create single render pass for all viewports
    const renderPass = commandEncoder.beginRenderPass({
      colorAttachments: [{
        view: textureView,
        clearValue: { r: 0.06, g: 0.08, b: 0.15, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
      depthStencilAttachment: {
        view: this.depthTexture.createView(),
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });

    // Render all cars (local + remote in multiplayer, or just main car in single player)
    const carsToRender = activeCars.length > 0 ? activeCars : (this.car ? [this.car] : []);

    // Debug: log car positions occasionally
    if (isMultiplayer && Math.random() < 0.02) {
      console.log('[Renderer] Rendering cars:', carsToRender.length, 'activeCars:', activeCars.length, 'this.cars:', this.cars.length);
      carsToRender.forEach((car, i) => {
        const pos = car.getPosition();
        console.log(`[Renderer] Car ${i}: pos=(${pos[0].toFixed(2)}, ${pos[1].toFixed(2)}, ${pos[2].toFixed(2)})`);
      });
    }

    this.renderViewport(
      renderPass,
      groundModelMatrix,
      carsToRender,
      this.camera,
      0,
      0,
      this.canvas.width,
      this.canvas.height
    );

    // End the single render pass
    renderPass.end();
    
    // Submit
    this.device.queue.submit([commandEncoder.finish()]);
    
    // Next frame
    requestAnimationFrame((t) => this.render(t));
  }
  
  private renderViewport(
    renderPass: GPURenderPassEncoder,
    groundModelMatrix: Mat4,
    cars: Car[],
    camera: Camera,
    viewportX: number,
    viewportY: number,
    viewportWidth: number,
    viewportHeight: number
  ): void {
    if (!this.device || !this.mapObjectsBuffer || !this.collectiblesBuffer || !this.powerupsBuffer) return;

    // Set viewport and scissor rect for this player's region
    renderPass.setViewport(viewportX, viewportY, viewportWidth, viewportHeight, 0, 1);
    renderPass.setScissorRect(viewportX, viewportY, viewportWidth, viewportHeight);
    
    // Draw ground first
    this.updateUniforms(groundModelMatrix, this.groundUniformBuffer, camera, viewportWidth, viewportHeight);
    renderPass.setPipeline(this.groundPipeline);
    renderPass.setBindGroup(0, this.groundBindGroup);
    renderPass.setVertexBuffer(0, this.groundVertexBuffer);
    renderPass.draw(this.groundVertexCount);
    
    // Draw map objects (ramps, checkpoints)
    if (this.mapObjectsCount > 0) {
      this.updateUniforms(groundModelMatrix, this.groundUniformBuffer, camera, viewportWidth, viewportHeight);
      renderPass.setPipeline(this.groundPipeline);
      renderPass.setBindGroup(0, this.groundBindGroup);
      renderPass.setVertexBuffer(0, this.mapObjectsBuffer);
      renderPass.draw(this.mapObjectsCount);
    }
    
    // Draw collectibles
    if (this.collectiblesCount > 0) {
      this.updateUniforms(groundModelMatrix, this.groundUniformBuffer, camera, viewportWidth, viewportHeight);
      renderPass.setPipeline(this.carPipeline);
      renderPass.setBindGroup(0, this.groundBindGroup);
      renderPass.setVertexBuffer(0, this.collectiblesBuffer);
      renderPass.draw(this.collectiblesCount);
    }
    
    // Draw powerups
    if (this.powerupsCount > 0) {
      this.updateUniforms(groundModelMatrix, this.groundUniformBuffer, camera, viewportWidth, viewportHeight);
      renderPass.setPipeline(this.carPipeline);
      renderPass.setBindGroup(0, this.groundBindGroup);
      renderPass.setVertexBuffer(0, this.powerupsBuffer);
      renderPass.draw(this.powerupsCount);
    }
    
    // Draw cars - each car uses its own uniform buffer to avoid WebGPU overwrite issue
    const numCars = Math.min(cars.length, Renderer.MAX_CARS);
    for (let index = 0; index < numCars; index++) {
      const car = cars[index];
      const carPos = car.getPosition();
      const carRot = car.getRotation();

      // DEBUG: Log every car's render position occasionally
      if (Math.random() < 0.01) {
        console.log(`[Renderer] Drawing car ${index}: pos=(${carPos[0].toFixed(2)}, ${carPos[1].toFixed(2)}, ${carPos[2].toFixed(2)}) rot=${carRot.toFixed(2)}`);
      }

      const carModelMatrix = createMat4();
      identity(carModelMatrix);
      translate(carModelMatrix, carModelMatrix, carPos);
      rotateY(carModelMatrix, carModelMatrix, carRot);

      // Use per-car uniform buffer and bind group
      this.updateUniforms(carModelMatrix, this.carUniformBuffers[index], camera, viewportWidth, viewportHeight);
      renderPass.setPipeline(this.carPipeline);
      renderPass.setBindGroup(0, this.carBindGroups[index]);
      renderPass.setVertexBuffer(0, this.carVertexBuffer);
      renderPass.draw(this.carVertexCount);
    }
  }

  private renderEditor(): void {
    if (!this.device || !this.context || !this.editorManager) return;
    
    const editorState = this.editorManager.getEditorState();
    const editorRenderer = this.editorManager.getEditorRenderer();
    const editorCamera = this.editorManager.getEditorCamera();
    
    // Create top-down orthographic camera
    const cameraPos: Vec3 = [editorCamera.targetX, editorCamera.y, editorCamera.targetZ];
    const cameraTarget: Vec3 = [editorCamera.targetX, 0, editorCamera.targetZ];
    
    // Get current texture
    const textureView = this.context.getCurrentTexture().createView();
    const commandEncoder = this.device.createCommandEncoder();
    
    // Render pass
    const renderPass = commandEncoder.beginRenderPass({
      colorAttachments: [{
        view: textureView,
        clearValue: { r: 0.06, g: 0.08, b: 0.15, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
      depthStencilAttachment: {
        view: this.depthTexture.createView(),
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });
    
    // Create orthographic projection for top-down view
    const mapSize = editorState.getMapSize();
    const orthoSize = mapSize * 0.6;
    const aspect = this.canvas.width / this.canvas.height;
    
    // Use perspective but from top-down angle
    const projectionMatrix = createMat4();
    perspective(projectionMatrix, Math.PI / 6, aspect, 0.1, 200);
    
    const viewMatrix = createMat4();
    lookAt(viewMatrix, cameraPos, cameraTarget, [0, 1, 0]);
    
    const viewProjectionMatrix = createMat4();
    multiply(viewProjectionMatrix, projectionMatrix, viewMatrix);
    
    // Ground matrix
    const groundModelMatrix = createMat4();
    identity(groundModelMatrix);
    
    // Update uniforms for ground
    const normalMatrix = createMat4();
    identity(normalMatrix);
    const uniformData = new Float32Array(64);
    uniformData.set(viewProjectionMatrix, 0);
    uniformData.set(groundModelMatrix, 16);
    uniformData.set(normalMatrix, 32);
    uniformData.set([0, 20, 0], 48); // Light from above
    uniformData[51] = 0;
    uniformData.set(cameraPos, 52);
    uniformData[55] = this.time;
    this.device.queue.writeBuffer(this.groundUniformBuffer, 0, uniformData.buffer, uniformData.byteOffset, uniformData.byteLength);
    
    // Draw ground
    renderPass.setPipeline(this.groundPipeline);
    renderPass.setBindGroup(0, this.groundBindGroup);
    renderPass.setVertexBuffer(0, this.groundVertexBuffer);
    renderPass.draw(this.groundVertexCount);
    
    // Draw editor blocks as obstacles
    const blocks = editorState.getBlocks();
    if (blocks.length > 0) {
      // Create a combined map with blocks as obstacles
      const editorMap: MapConfig = {
        id: 'editor',
        name: 'Editor',
        description: '',
        type: 'freeRoam',
        size: mapSize,
        spawnPoint: editorState.getSpawnPoint(),
        color: [0.15, 0.4, 0.15],
        obstacles: blocks.map(block => ({
          x: block.x,
          z: block.z,
          w: block.w,
          h: block.h,
          d: block.d,
          color: block.color,
        })),
      };
      
      // Create geometry for blocks
      const blocksGeometry = createMap(editorMap);
      const blocksVertexData = this.interleaveVertexData(blocksGeometry);
      
      // Create temporary buffer for blocks
      const blocksBuffer = this.device.createBuffer({
        size: blocksVertexData.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
      this.device.queue.writeBuffer(blocksBuffer, 0, blocksVertexData.buffer, blocksVertexData.byteOffset, blocksVertexData.byteLength);
      
      renderPass.setPipeline(this.groundPipeline);
      renderPass.setBindGroup(0, this.groundBindGroup);
      renderPass.setVertexBuffer(0, blocksBuffer);
      renderPass.draw(blocksGeometry.vertexCount);
      
      // Cleanup temporary buffer after frame
      setTimeout(() => blocksBuffer.destroy(), 100);
    }
    
    // Draw grid if enabled
    if (editorRenderer && editorRenderer.getGridVertexCount() > 0) {
      const gridBuffer = editorRenderer.getGridBuffer();
      if (gridBuffer) {
        renderPass.setPipeline(this.groundPipeline);
        renderPass.setBindGroup(0, this.groundBindGroup);
        renderPass.setVertexBuffer(0, gridBuffer);
        renderPass.draw(editorRenderer.getGridVertexCount());
      }
    }
    
    // Draw selection outlines
    if (editorRenderer) {
      const selectionBuffers = editorRenderer.getSelectionBuffers();
      selectionBuffers.forEach((buffer: GPUBuffer, id: string) => {
        const geometry = editorRenderer.getSelectionGeometries().get(id);
        if (geometry) {
          renderPass.setPipeline(this.carPipeline);
          renderPass.setBindGroup(0, this.carBindGroups[0]);
          renderPass.setVertexBuffer(0, buffer);
          renderPass.draw(geometry.vertexCount);
        }
      });
    }

    // Draw ghost preview
    if (editorRenderer && editorRenderer.getGhostVertexCount() > 0) {
      const ghostBuffer = editorRenderer.getGhostBuffer();
      if (ghostBuffer) {
        renderPass.setPipeline(this.carPipeline);
        renderPass.setBindGroup(0, this.carBindGroups[0]);
        renderPass.setVertexBuffer(0, ghostBuffer);
        renderPass.draw(editorRenderer.getGhostVertexCount());
      }
    }
    
    renderPass.end();
    this.device.queue.submit([commandEncoder.finish()]);
  }

  start(): void {
    requestAnimationFrame((t) => this.render(t));
  }
}

