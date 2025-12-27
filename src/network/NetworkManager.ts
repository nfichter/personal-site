import type { InputState } from '../types';
import type {
  ClientMessage,
  ServerMessage,
  GameMode,
  PlayerInfo,
  CarNetState,
  CollectibleNetState,
  PowerupNetState,
  RaceProgress,
  RaceResult,
} from './protocol';
import { NetworkQualityMonitor } from './NetworkQuality';

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface RoomInfo {
  roomCode: string;
  playerId: string;
  players: PlayerInfo[];
  mapId: string;
  mode: GameMode;
}

export interface GameStateUpdate {
  seq: number;
  timestamp: number;
  cars: CarNetState[];
  collectibles: CollectibleNetState[];
  powerups: PowerupNetState[];
}

type MessageHandler<T extends ServerMessage['type']> = (
  message: Extract<ServerMessage, { type: T }>
) => void;

export class NetworkManager {
  private ws: WebSocket | null = null;
  private serverUrl: string = '';
  private connectionState: ConnectionState = 'idle';
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;
  private reconnectDelay: number = 1000;
  private reconnectTimeoutId: number | null = null;
  private isReconnecting: boolean = false;

  // Player/room state
  private playerId: string | null = null;
  private roomCode: string | null = null;
  private roomInfo: RoomInfo | null = null;
  private reconnectionToken: string | null = null;

  // Input tracking
  private inputSequence: number = 0;
  private lastSentInput: InputState | null = null;

  // Message queue for offline period
  private messageQueue: ClientMessage[] = [];

  // Network quality monitoring
  private networkQuality: NetworkQualityMonitor = new NetworkQualityMonitor();

  // Event handlers
  private handlers: Map<string, Set<Function>> = new Map();

  // Callbacks for promises
  private pendingCallbacks: Map<string, { resolve: Function; reject: Function }> = new Map();

  constructor() {
    // Load stored reconnection token
    const storedToken = localStorage.getItem('reconnectionToken');
    const storedPlayerId = localStorage.getItem('playerId');
    if (storedToken && storedPlayerId) {
      this.reconnectionToken = storedToken;
      this.playerId = storedPlayerId;
    }

    // Add beforeunload handler to send LEAVE_ROOM
    window.addEventListener('beforeunload', () => {
      if (this.isConnected() && this.playerId) {
        // Try to send leave, but don't wait for response
        this.send({ type: 'LEAVE_ROOM' });
      }
    });
  }

  connect(serverUrl: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }

      this.serverUrl = serverUrl;
      this.connectionState = this.isReconnecting ? 'reconnecting' : 'connecting';

      try {
        this.ws = new WebSocket(serverUrl);

        this.ws.onopen = () => {
          console.log('Connected to server');
          
          // If reconnecting, attempt to reconnect to room
          if (this.isReconnecting && this.playerId && this.reconnectionToken) {
            this.send({
              type: 'RECONNECT',
              playerId: this.playerId,
              reconnectionToken: this.reconnectionToken,
            });
            // State will be updated when ROOM_JOINED is received
          } else {
            this.connectionState = 'connected';
            this.reconnectAttempts = 0;
            this.isReconnecting = false;
            this.emit('connected', null);
            
            // Replay queued messages
            this.replayQueuedMessages();
          }
          
          resolve();
        };

        this.ws.onclose = () => {
          console.log('Disconnected from server');
          
          // If we were connected and have a room, try to reconnect
          if (this.connectionState === 'connected' && this.playerId && this.reconnectionToken) {
            this.connectionState = 'reconnecting';
            this.isReconnecting = true;
            this.emit('reconnecting', null);
            this.attemptReconnect();
          } else {
            this.connectionState = 'disconnected';
            this.emit('disconnected', null);
            this.attemptReconnect();
          }
        };

        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          if (this.connectionState === 'connecting') {
            reject(new Error('Failed to connect'));
          }
        };

        this.ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data) as ServerMessage;
            this.handleMessage(message);
          } catch (err) {
            console.error('Failed to parse message:', err);
          }
        };
        
        // Start ping/pong for network quality
        this.networkQuality.startPinging();
      } catch (err) {
        this.connectionState = 'disconnected';
        reject(err);
      }
    });
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connectionState = 'disconnected';
    this.isReconnecting = false;
    this.networkQuality.stopPinging();
    this.networkQuality.reset();
    
    // Clear reconnection timeout
    if (this.reconnectTimeoutId !== null) {
      clearTimeout(this.reconnectTimeoutId);
      this.reconnectTimeoutId = null;
    }
    
    this.playerId = null;
    this.roomCode = null;
    this.roomInfo = null;
    this.reconnectionToken = null;
    this.messageQueue = [];
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log('Max reconnect attempts reached');
      this.connectionState = 'disconnected';
      this.isReconnecting = false;
      this.emit('reconnectFailed', null);
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);

    console.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);

    this.reconnectTimeoutId = window.setTimeout(() => {
      if (this.connectionState === 'disconnected' || this.connectionState === 'reconnecting') {
        this.connect(this.serverUrl).catch(() => {
          // Will trigger another reconnect attempt via onclose
        });
      }
    }, delay);
  }

  reconnect(): void {
    if (!this.playerId || !this.reconnectionToken) {
      console.error('Cannot reconnect: missing playerId or token');
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      // Already connected, just send reconnect message
      this.send({
        type: 'RECONNECT',
        playerId: this.playerId,
        reconnectionToken: this.reconnectionToken,
      });
    } else {
      // Need to reconnect WebSocket first
      this.connectionState = 'reconnecting';
      this.isReconnecting = true;
      this.attemptReconnect();
    }
  }

  private replayQueuedMessages(): void {
    while (this.messageQueue.length > 0) {
      const message = this.messageQueue.shift();
      if (message) {
        this.send(message);
      }
    }
  }

  // Room operations

  createRoom(playerName: string, mode: GameMode, mapId: string): Promise<RoomInfo> {
    return new Promise((resolve, reject) => {
      this.pendingCallbacks.set('createRoom', { resolve, reject });
      this.send({ type: 'CREATE_ROOM', playerName, mode, mapId });

      // Timeout after 10 seconds
      setTimeout(() => {
        if (this.pendingCallbacks.has('createRoom')) {
          this.pendingCallbacks.delete('createRoom');
          reject(new Error('Create room timed out'));
        }
      }, 10000);
    });
  }

  joinRoom(roomCode: string, playerName: string): Promise<RoomInfo> {
    return new Promise((resolve, reject) => {
      this.pendingCallbacks.set('joinRoom', { resolve, reject });
      this.send({ type: 'JOIN_ROOM', roomCode, playerName });

      // Timeout after 10 seconds
      setTimeout(() => {
        if (this.pendingCallbacks.has('joinRoom')) {
          this.pendingCallbacks.delete('joinRoom');
          reject(new Error('Join room timed out'));
        }
      }, 10000);
    });
  }

  leaveRoom(): void {
    this.send({ type: 'LEAVE_ROOM' });
    this.roomCode = null;
    this.roomInfo = null;
    this.playerId = null;
    this.reconnectionToken = null;
    localStorage.removeItem('reconnectionToken');
    localStorage.removeItem('playerId');
  }

  readyUp(): void {
    this.send({ type: 'READY_UP' });
  }

  startGame(): void {
    console.log('[NetworkManager] Sending START_GAME message');
    this.send({ type: 'START_GAME' });
  }

  sendChat(message: string): void {
    this.send({ type: 'CHAT', message });
  }

  // Input sending

  sendInput(input: InputState): void {
    // Only send if input has changed
    if (this.lastSentInput && this.inputsEqual(input, this.lastSentInput)) {
      return;
    }

    this.inputSequence++;
    this.lastSentInput = { ...input };

    console.log('[NetworkManager] Sending input:', input, 'seq:', this.inputSequence);

    this.send({
      type: 'PLAYER_INPUT',
      seq: this.inputSequence,
      input,
      timestamp: Date.now(),
    });
  }

  private inputsEqual(a: InputState, b: InputState): boolean {
    return (
      a.forward === b.forward &&
      a.backward === b.backward &&
      a.left === b.left &&
      a.right === b.right &&
      a.brake === b.brake &&
      a.powerup === b.powerup
    );
  }

  // Message handling

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'ROOM_CREATED':
      case 'ROOM_JOINED': {
        this.playerId = message.playerId;
        this.roomCode = message.roomCode;
        
        // Store reconnection token
        if (message.type === 'ROOM_JOINED' && message.reconnectionToken) {
          this.reconnectionToken = message.reconnectionToken;
          localStorage.setItem('reconnectionToken', message.reconnectionToken);
          localStorage.setItem('playerId', message.playerId);
        }
        
        this.roomInfo = {
          roomCode: message.roomCode,
          playerId: message.playerId,
          players: message.type === 'ROOM_JOINED' ? message.players : [],
          mapId: message.type === 'ROOM_JOINED' ? message.mapId : '',
          mode: message.type === 'ROOM_JOINED' ? message.mode : 'freeRoam',
        };

        // If we were reconnecting, we're now connected
        if (this.isReconnecting) {
          this.connectionState = 'connected';
          this.isReconnecting = false;
          this.reconnectAttempts = 0;
          this.emit('reconnected', null);
        }

        // Try both callbacks since server sends ROOM_JOINED for both create and join
        let callback = this.pendingCallbacks.get('createRoom');
        let callbackKey = 'createRoom';
        if (!callback) {
          callback = this.pendingCallbacks.get('joinRoom');
          callbackKey = 'joinRoom';
        }
        if (callback) {
          this.pendingCallbacks.delete(callbackKey);
          callback.resolve(this.roomInfo);
        }
        break;
      }

      case 'PLAYER_JOINED':
        if (this.roomInfo) {
          // Only add if not already in the list (prevent duplicates)
          if (!this.roomInfo.players.find((p) => p.id === message.player.id)) {
            this.roomInfo.players.push(message.player);
          }
        }
        this.emit('playerJoined', message.player);
        break;

      case 'PLAYER_DISCONNECTED':
        this.emit('playerDisconnected', {
          playerId: message.playerId,
          playerName: message.playerName,
        });
        break;

      case 'PLAYER_RECONNECTED':
        this.emit('playerReconnected', {
          playerId: message.playerId,
          playerName: message.playerName,
        });
        break;

      case 'PLAYER_LEFT':
        if (this.roomInfo) {
          this.roomInfo.players = this.roomInfo.players.filter(
            (p) => p.id !== message.playerId
          );
        }
        this.emit('playerLeft', message.playerId);
        break;

      case 'PONG':
        this.networkQuality.receivePong(message.timestamp);
        break;

      case 'ROOM_STATE':
        if (this.roomInfo) {
          this.roomInfo.players = message.players;
        }
        this.emit('roomState', { players: message.players, hostId: message.hostId });
        break;

      case 'GAME_STARTING':
        this.emit('gameStarting', message.countdown);
        break;

      case 'GAME_STARTED':
        this.emit('gameStarted', null);
        break;

      case 'GAME_STATE':
        this.emit('gameState', {
          seq: message.seq,
          timestamp: message.timestamp,
          cars: message.cars,
          collectibles: message.collectibles,
          powerups: message.powerups,
        } as GameStateUpdate);
        break;

      case 'INPUT_ACK':
        this.emit('inputAck', message.seq);
        break;

      case 'RACE_UPDATE':
        this.emit('raceUpdate', message.progress);
        break;

      case 'RACE_FINISHED':
        this.emit('raceFinished', message.results);
        break;

      case 'CHAT':
        this.emit('chat', {
          playerId: message.playerId,
          playerName: message.playerName,
          message: message.message,
        });
        break;

      case 'ERROR': {
        console.error('Server error:', message.code, message.message);
        this.emit('error', { code: message.code, message: message.message });

        // Reject any pending callbacks
        for (const [key, callback] of this.pendingCallbacks) {
          callback.reject(new Error(message.message));
          this.pendingCallbacks.delete(key);
        }
        break;
      }
    }
  }

  // Event system

  on(event: string, handler: Function): void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
  }

  off(event: string, handler?: Function): void {
    if (handler) {
      this.handlers.get(event)?.delete(handler);
    } else {
      this.handlers.delete(event);
    }
  }

  private emit(event: string, data: unknown): void {
    const eventHandlers = this.handlers.get(event);
    if (eventHandlers) {
      for (const handler of eventHandlers) {
        try {
          handler(data);
        } catch (err) {
          console.error(`Error in ${event} handler:`, err);
        }
      }
    }
  }

  // Utility

  private send(message: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      // Queue message if offline (except for reconnection attempts)
      if (message.type !== 'RECONNECT' && this.connectionState === 'reconnecting') {
        this.messageQueue.push(message);
      }
    }
  }

  // Send ping for network quality
  sendPing(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const timestamp = this.networkQuality.sendPing();
      this.send({ type: 'PING', timestamp });
    }
  }

  getNetworkQuality() {
    return {
      latency: this.networkQuality.getAverageLatency(),
      quality: this.networkQuality.getQuality(),
      packetLoss: this.networkQuality.getPacketLoss(),
    };
  }

  isConnected(): boolean {
    return this.connectionState === 'connected';
  }

  getIsReconnecting(): boolean {
    return this.isReconnecting;
  }

  getConnectionState(): ConnectionState {
    return this.connectionState;
  }

  getPlayerId(): string | null {
    return this.playerId;
  }

  getRoomCode(): string | null {
    return this.roomCode;
  }

  getRoomInfo(): RoomInfo | null {
    return this.roomInfo;
  }

  getInputSequence(): number {
    return this.inputSequence;
  }
}

// Singleton instance
export const networkManager = new NetworkManager();
