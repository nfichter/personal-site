import type { WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import {
  type GameMode,
  type ServerMessage,
  type ClientMessage,
  type CarNetState,
  type CollectibleNetState,
  type PowerupNetState,
  type RaceProgress,
  type RaceResult,
  type PlayerInfo,
  type InputState,
  getPlayerColor,
} from './protocol.js';
import type { Player, RoomState, ServerCollectible, ServerPowerup, ServerCheckpoint } from './types.js';
import { ServerPhysics } from './ServerPhysics.js';

const MAX_PLAYERS = 4;
const TICK_RATE = 20; // 20 ticks per second (50ms)
const PHYSICS_STEPS_PER_TICK = 3; // Run physics at 60Hz (20 * 3 = 60)
const COUNTDOWN_SECONDS = 3;
const RECONNECT_TIMEOUT = 30000; // 30 seconds
const MAX_INPUTS_PER_SECOND = 60;
const INPUT_TIMESTAMP_TOLERANCE = 5000; // 5 seconds

// Spawn points for up to 4 players
const SPAWN_OFFSETS = [
  [0, 0],
  [3, 0],
  [0, 3],
  [3, 3],
];

export class Room {
  readonly code: string;
  readonly mode: GameMode;
  readonly mapId: string;
  private state: RoomState = 'LOBBY';
  private players: Map<string, Player> = new Map();
  private disconnectedPlayers: Map<string, { player: Player; disconnectTime: number }> = new Map();
  private reconnectionTokens: Map<string, string> = new Map(); // playerId -> token
  private hostId: string | null = null;
  private createdAt: number = Date.now();
  private onEmpty: () => void;
  private reconnectCleanupInterval: NodeJS.Timeout | null = null;

  // Physics
  private physics: ServerPhysics;
  private physicsReady: boolean = false;

  // Game state
  private gameLoop: NodeJS.Timeout | null = null;
  private stateSeq: number = 0;
  private gameStartTime: number = 0;

  // Collectibles and powerups
  private collectibles: ServerCollectible[] = [];
  private powerups: ServerPowerup[] = [];

  // Race state
  private checkpoints: ServerCheckpoint[] = [];
  private totalLaps: number = 3;
  private finishOrder: string[] = [];

  constructor(code: string, mode: GameMode, mapId: string, onEmpty: () => void) {
    this.code = code;
    this.mode = mode;
    this.mapId = mapId;
    this.onEmpty = onEmpty;
    this.physics = new ServerPhysics();

    // Initialize physics and map asynchronously
    this.initializePhysics();

    // Start cleanup interval for disconnected players
    this.reconnectCleanupInterval = setInterval(() => {
      this.cleanupDisconnectedPlayers();
    }, 5000); // Check every 5 seconds
  }

  private async initializePhysics(): Promise<void> {
    try {
      await this.physics.init();
      this.physicsReady = true;
      console.log(`Room ${this.code}: Physics initialized`);

      // Set up environment based on map
      // TODO: Load actual map config
      this.physics.setEnvironment([], [], 40);

      if (this.mode === 'racing') {
        this.totalLaps = 3;
        // TODO: Load checkpoints from map config
      }
    } catch (err) {
      console.error(`Room ${this.code}: Failed to initialize physics:`, err);
    }
  }

  canJoin(): boolean {
    return this.state === 'LOBBY' && this.players.size < MAX_PLAYERS;
  }

  addPlayer(socket: WebSocket, name: string, isHost: boolean): Player | null {
    if (!this.canJoin()) return null;

    const playerId = uuidv4();
    const playerIndex = this.players.size;
    const carColor = getPlayerColor(playerIndex);

    const player: Player = {
      id: playerId,
      name,
      socket,
      ready: false,
      isHost,
      carColor,
      currentInput: {
        forward: false,
        backward: false,
        left: false,
        right: false,
        brake: false,
        powerup: false,
      },
      lastInputSeq: 0,
      currentLap: 0,
      currentCheckpoint: 0,
      lapTimes: [],
      finished: false,
      finishTime: null,
    };

    this.players.set(playerId, player);

    if (isHost) {
      this.hostId = playerId;
    }

    // Create physics car
    const spawnOffset = SPAWN_OFFSETS[playerIndex] || [0, 0];
    if (this.physicsReady) {
      this.physics.createCar(playerId, spawnOffset[0], 0.5, spawnOffset[1]);
    }

    // Generate reconnection token (simple UUID-based token)
    const reconnectionToken = `${playerId}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    this.reconnectionTokens.set(playerId, reconnectionToken);

    // Send room joined to new player
    this.send(socket, {
      type: 'ROOM_JOINED',
      roomCode: this.code,
      playerId,
      players: this.getPlayerInfoList(),
      mapId: this.mapId,
      mode: this.mode,
      reconnectionToken,
    });

    // Notify other players
    this.broadcastExcept(playerId, {
      type: 'PLAYER_JOINED',
      player: this.getPlayerInfo(player),
    });

    return player;
  }

  removePlayer(playerId: string, isDisconnect: boolean = false): void {
    const player = this.players.get(playerId);
    if (!player) return;

    // If disconnecting during gameplay, move to disconnected map instead of removing
    if (isDisconnect && this.state === 'PLAYING') {
      this.disconnectedPlayers.set(playerId, {
        player,
        disconnectTime: Date.now(),
      });
      this.players.delete(playerId);

      // Pause player's car (set input to neutral)
      player.currentInput = {
        forward: false,
        backward: false,
        left: false,
        right: false,
        brake: false,
        powerup: false,
      };

      // Notify other players
      this.broadcast({
        type: 'PLAYER_DISCONNECTED',
        playerId,
        playerName: player.name,
      });

      return;
    }

    // Normal removal (leave room or disconnect in lobby)
    this.players.delete(playerId);
    this.disconnectedPlayers.delete(playerId);
    this.reconnectionTokens.delete(playerId);
    if (this.physicsReady) {
      this.physics.removeCar(playerId);
    }

    // Notify remaining players
    this.broadcast({
      type: 'PLAYER_LEFT',
      playerId,
    });

    // Handle host migration
    if (playerId === this.hostId && this.players.size > 0) {
      const newHost = this.players.values().next().value;
      if (newHost) {
        this.hostId = newHost.id;
        newHost.isHost = true;
        this.broadcast({
          type: 'ROOM_STATE',
          players: this.getPlayerInfoList(),
          hostId: this.hostId,
        });
      }
    }

    // Check if room is empty
    if (this.players.size === 0 && this.disconnectedPlayers.size === 0) {
      this.shutdown();
      this.onEmpty();
    }
  }

  reconnectPlayer(socket: WebSocket, playerId: string, token: string): boolean {
    const disconnected = this.disconnectedPlayers.get(playerId);
    if (!disconnected) {
      return false;
    }

    // Validate token
    const expectedToken = this.reconnectionTokens.get(playerId);
    if (!expectedToken || expectedToken !== token) {
      console.warn(`Invalid reconnection token for player ${playerId}`);
      return false;
    }

    const { player } = disconnected;
    player.socket = socket;

    // Restore player to active players
    this.disconnectedPlayers.delete(playerId);
    this.players.set(playerId, player);

    // Send full game state to reconnecting player
    if (this.state === 'PLAYING') {
      // Get current game state
      const cars: CarNetState[] = this.physics.getAllCarStates();
      const collectibles: CollectibleNetState[] = this.collectibles.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        z: c.z,
        typeIndex: c.typeIndex,
        rotation: c.rotation,
        collected: c.collected,
      }));
      const powerups: PowerupNetState[] = this.powerups.map((p) => ({
        id: p.id,
        x: p.x,
        y: p.y,
        z: p.z,
        typeIndex: p.typeIndex,
        rotation: p.rotation,
        collected: p.collected,
      }));

      this.send(socket, {
        type: 'GAME_STATE',
        seq: this.stateSeq,
        timestamp: Date.now(),
        cars,
        collectibles,
        powerups,
      });

      // Send race progress if racing mode
      if (this.mode === 'racing') {
        const progress: RaceProgress[] = Array.from(this.players.values()).map((p, index) => ({
          playerId: p.id,
          currentLap: p.currentLap,
          currentCheckpoint: p.currentCheckpoint,
          finished: p.finished,
          finishTime: p.finishTime,
          position: index + 1,
        }));
        this.send(socket, { type: 'RACE_UPDATE', progress });
      }
    }

    // Notify other players
    this.broadcast({
      type: 'PLAYER_RECONNECTED',
      playerId,
      playerName: player.name,
    });

    // Send room state (reuse existing token)
    const existingToken = this.reconnectionTokens.get(playerId) || '';
    this.send(socket, {
      type: 'ROOM_JOINED',
      roomCode: this.code,
      playerId,
      players: this.getPlayerInfoList(),
      mapId: this.mapId,
      mode: this.mode,
      reconnectionToken: existingToken,
    });

    return true;
  }

  private cleanupDisconnectedPlayers(): void {
    const now = Date.now();
    for (const [playerId, { player }] of this.disconnectedPlayers) {
      const disconnected = this.disconnectedPlayers.get(playerId);
      if (!disconnected) continue;

      if (now - disconnected.disconnectTime > RECONNECT_TIMEOUT) {
        // Timeout exceeded, permanently remove player
        console.log(`Player ${playerId} reconnection timeout exceeded`);
        this.disconnectedPlayers.delete(playerId);
        this.reconnectionTokens.delete(playerId);
        if (this.physicsReady) {
          this.physics.removeCar(playerId);
        }

        this.broadcast({
          type: 'PLAYER_LEFT',
          playerId,
        });

        // Handle host migration if needed
        if (playerId === this.hostId && this.players.size > 0) {
          const newHost = this.players.values().next().value;
          if (newHost) {
            this.hostId = newHost.id;
            newHost.isHost = true;
            this.broadcast({
              type: 'ROOM_STATE',
              players: this.getPlayerInfoList(),
              hostId: this.hostId,
            });
          }
        }
      }
    }

    // Check if room is empty
    if (this.players.size === 0 && this.disconnectedPlayers.size === 0) {
      this.shutdown();
      this.onEmpty();
    }
  }

  handleMessage(playerId: string, message: ClientMessage): void {
    const player = this.players.get(playerId);
    if (!player) return;

    switch (message.type) {
      case 'PLAYER_INPUT':
        this.handleInput(player, message.seq, message.input, message.timestamp);
        break;

      case 'PING':
        // Respond to ping immediately
        this.send(player.socket, {
          type: 'PONG',
          timestamp: message.timestamp,
        });
        break;

      case 'READY_UP':
        player.ready = !player.ready;
        this.broadcast({
          type: 'ROOM_STATE',
          players: this.getPlayerInfoList(),
          hostId: this.hostId!,
        });
        break;

      case 'START_GAME':
        console.log(`[Room ${this.code}] START_GAME received from ${player.name}, isHost: ${player.isHost}, canStart: ${this.canStartGame()}`);
        if (player.isHost && this.canStartGame()) {
          this.startCountdown();
        }
        break;

      case 'CHAT':
        this.broadcast({
          type: 'CHAT',
          playerId: player.id,
          playerName: player.name,
          message: message.message.slice(0, 200), // Limit length
        });
        break;

      case 'LEAVE_ROOM':
        this.removePlayer(playerId);
        break;
    }
  }

  private handleInput(player: Player, seq: number, input: InputState, timestamp?: number): void {
    if (this.state !== 'PLAYING') return;

    // Input rate limiting
    const now = Date.now();
    if (!player.lastInputTime) {
      player.lastInputTime = now;
      player.inputCount = 0;
    }

    // Reset counter every second
    if (now - player.lastInputTime >= 1000) {
      player.inputCount = 0;
      player.lastInputTime = now;
    }

    player.inputCount = (player.inputCount || 0) + 1;
    if (player.inputCount > MAX_INPUTS_PER_SECOND) {
      console.warn(`Player ${player.id} exceeded input rate limit`);
      return; // Drop input
    }

    // Validate timestamp if provided
    if (timestamp !== undefined) {
      const timeDiff = Math.abs(now - timestamp);
      if (timeDiff > INPUT_TIMESTAMP_TOLERANCE) {
        console.warn(`Player ${player.id} sent input with suspicious timestamp (diff: ${timeDiff}ms)`);
        // Still process, but log for review
      }
    }

    player.currentInput = input;
    player.lastInputSeq = seq;

    // Acknowledge input
    this.send(player.socket, { type: 'INPUT_ACK', seq });
  }

  private canStartGame(): boolean {
    if (this.players.size < 1) return false; // At least 1 player for testing
    // All players must be ready (or just host for solo testing)
    if (this.players.size === 1) return true;
    for (const player of this.players.values()) {
      console.log(`[Room ${this.code}] canStartGame check: ${player.name} ready=${player.ready} isHost=${player.isHost}`);
      if (!player.ready && !player.isHost) return false;
    }
    return true;
  }

  private startCountdown(): void {
    this.state = 'COUNTDOWN';
    let countdown = COUNTDOWN_SECONDS;

    const countdownInterval = setInterval(() => {
      this.broadcast({ type: 'GAME_STARTING', countdown });
      countdown--;

      if (countdown < 0) {
        clearInterval(countdownInterval);
        this.startGame();
      }
    }, 1000);
  }

  private startGame(): void {
    this.state = 'PLAYING';
    this.gameStartTime = Date.now();
    this.stateSeq = 0;

    // Reset race state and ensure physics cars exist
    let playerIndex = 0;
    for (const player of this.players.values()) {
      player.currentLap = 0;
      player.currentCheckpoint = 0;
      player.lapTimes = [];
      player.finished = false;
      player.finishTime = null;

      // Ensure physics car exists and is reset to spawn position
      if (this.physicsReady) {
        const spawnOffset = SPAWN_OFFSETS[playerIndex] || [0, 0];
        this.physics.resetCar(player.id, spawnOffset[0], 0.5, spawnOffset[1], 0);
      }
      playerIndex++;
    }
    this.finishOrder = [];

    // Notify all players
    this.broadcast({ type: 'GAME_STARTED' });

    // Start game loop
    this.gameLoop = setInterval(() => this.tick(), 1000 / TICK_RATE);
  }

  private tick(): void {
    if (this.state !== 'PLAYING' || !this.physicsReady) return;

    // Step physics multiple times for smoother simulation
    // Apply input before each physics step for consistent force application
    for (let i = 0; i < PHYSICS_STEPS_PER_TICK; i++) {
      // Apply inputs to physics before each step
      for (const [playerId, player] of this.players) {
        this.physics.applyInput(playerId, player.currentInput, false);
      }
      this.physics.step();
    }

    // Debug: Log car states every 20 ticks (once per second)
    if (this.stateSeq % 20 === 0) {
      const cars = this.physics.getAllCarStates();
      for (const car of cars) {
        const player = this.players.get(car.playerId);
        console.log(`[Room ${this.code}] Car ${player?.name}: pos=(${car.x.toFixed(2)}, ${car.y.toFixed(2)}, ${car.z.toFixed(2)}) speed=${car.speed.toFixed(2)} input=`, player?.currentInput);
      }
    }

    // Check checkpoint progression (racing mode)
    if (this.mode === 'racing') {
      for (const player of this.players.values()) {
        if (!player.finished) {
          this.checkCheckpoints(player);
        }
      }
    }

    // Broadcast state
    this.stateSeq++;
    this.broadcastGameState();

    // Check race completion
    if (this.mode === 'racing') {
      this.checkRaceCompletion();
    }
  }

  private checkCheckpoints(player: Player): void {
    if (this.checkpoints.length === 0) return;

    const nextCheckpoint = this.checkpoints.find(
      (cp) => cp.order === player.currentCheckpoint
    );
    if (!nextCheckpoint) return;

    if (this.physics.isCarInCheckpoint(player.id, nextCheckpoint)) {
      player.currentCheckpoint++;

      // Check if lap completed
      if (player.currentCheckpoint >= this.checkpoints.length) {
        player.currentCheckpoint = 0;
        player.currentLap++;

        const lapTime = Date.now() - this.gameStartTime;
        player.lapTimes.push(lapTime);

        // Check if race finished
        if (player.currentLap >= this.totalLaps) {
          player.finished = true;
          player.finishTime = Date.now() - this.gameStartTime;
          this.finishOrder.push(player.id);
        }
      }
    }
  }

  private checkRaceCompletion(): void {
    let allFinished = true;
    for (const player of this.players.values()) {
      if (!player.finished) {
        allFinished = false;
        break;
      }
    }

    if (allFinished && this.players.size > 0) {
      this.endRace();
    }
  }

  private endRace(): void {
    this.state = 'FINISHED';

    if (this.gameLoop) {
      clearInterval(this.gameLoop);
      this.gameLoop = null;
    }

    const results: RaceResult[] = this.finishOrder.map((playerId, index) => {
      const player = this.players.get(playerId);
      return {
        playerId,
        playerName: player?.name || 'Unknown',
        position: index + 1,
        finishTime: player?.finishTime || null,
        bestLapTime: player ? Math.min(...player.lapTimes) : null,
      };
    });

    this.broadcast({ type: 'RACE_FINISHED', results });
  }

  private broadcastGameState(): void {
    // Get car states from physics
    const cars: CarNetState[] = this.physics.getAllCarStates();

    const collectibles: CollectibleNetState[] = this.collectibles.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      z: c.z,
      typeIndex: c.typeIndex,
      rotation: c.rotation,
      collected: c.collected,
    }));
    const powerups: PowerupNetState[] = this.powerups.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      z: p.z,
      typeIndex: p.typeIndex,
      rotation: p.rotation,
      collected: p.collected,
    }));

    this.broadcast({
      type: 'GAME_STATE',
      seq: this.stateSeq,
      timestamp: Date.now(),
      cars,
      collectibles,
      powerups,
    });

    // Broadcast race progress if racing mode
    if (this.mode === 'racing') {
      const progress: RaceProgress[] = Array.from(this.players.values()).map((player, index) => ({
        playerId: player.id,
        currentLap: player.currentLap,
        currentCheckpoint: player.currentCheckpoint,
        finished: player.finished,
        finishTime: player.finishTime,
        position: index + 1, // TODO: Calculate based on progress
      }));
      this.broadcast({ type: 'RACE_UPDATE', progress });
    }
  }

  private getPlayerInfo(player: Player): PlayerInfo {
    return {
      id: player.id,
      name: player.name,
      ready: player.ready,
      isHost: player.isHost,
      carColor: player.carColor,
    };
  }

  private getPlayerInfoList(): PlayerInfo[] {
    return Array.from(this.players.values()).map((p) => this.getPlayerInfo(p));
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  private broadcast(message: ServerMessage): void {
    const data = JSON.stringify(message);
    for (const player of this.players.values()) {
      if (player.socket.readyState === player.socket.OPEN) {
        player.socket.send(data);
      }
    }
  }

  private broadcastExcept(excludeId: string, message: ServerMessage): void {
    const data = JSON.stringify(message);
    for (const player of this.players.values()) {
      if (player.id !== excludeId && player.socket.readyState === player.socket.OPEN) {
        player.socket.send(data);
      }
    }
  }

  shutdown(): void {
    if (this.gameLoop) {
      clearInterval(this.gameLoop);
      this.gameLoop = null;
    }

    if (this.reconnectCleanupInterval) {
      clearInterval(this.reconnectCleanupInterval);
      this.reconnectCleanupInterval = null;
    }

    // Cleanup physics
    this.physics.cleanup();

    // Close all connections
    for (const player of this.players.values()) {
      try {
        player.socket.close();
      } catch {
        // Ignore close errors
      }
    }

    // Close disconnected player sockets
    for (const { player } of this.disconnectedPlayers.values()) {
      try {
        player.socket.close();
      } catch {
        // Ignore close errors
      }
    }

    this.players.clear();
    this.disconnectedPlayers.clear();
    this.reconnectionTokens.clear();
  }

  isEmpty(): boolean {
    return this.players.size === 0;
  }

  getPlayerCount(): number {
    return this.players.size;
  }

  getCreatedAt(): number {
    return this.createdAt;
  }

  getState(): RoomState {
    return this.state;
  }
}
