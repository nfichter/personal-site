import type { WebSocket } from 'ws';
import { Room } from './Room.js';
import { generateRoomCode, type GameMode } from './protocol.js';

const MAX_ROOMS = 100;
const ROOM_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour

export class RoomManager {
  private rooms: Map<string, Room> = new Map();
  private playerToRoom: Map<string, string> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor() {
    // Start cleanup interval
    this.cleanupInterval = setInterval(() => {
      this.cleanupEmptyRooms();
    }, 60000); // Check every minute
  }

  createRoom(socket: WebSocket, playerName: string, mode: GameMode, mapId: string): Room | null {
    // Check room limit
    if (this.rooms.size >= MAX_ROOMS) {
      return null;
    }

    // Generate unique room code
    let roomCode: string;
    let attempts = 0;
    do {
      roomCode = generateRoomCode();
      attempts++;
      if (attempts > 100) {
        return null; // Too many attempts
      }
    } while (this.rooms.has(roomCode));

    // Create room
    const room = new Room(roomCode, mode, mapId, () => this.onRoomEmpty(roomCode));
    this.rooms.set(roomCode, room);

    // Add host player
    const player = room.addPlayer(socket, playerName, true);
    if (player) {
      this.playerToRoom.set(player.id, roomCode);
    }

    console.log(`Room created: ${roomCode} by ${playerName} (mode: ${mode}, map: ${mapId})`);
    return room;
  }

  joinRoom(roomCode: string, socket: WebSocket, playerName: string): Room | null {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      return null;
    }

    if (!room.canJoin()) {
      return null;
    }

    const player = room.addPlayer(socket, playerName, false);
    if (player) {
      this.playerToRoom.set(player.id, roomCode);
    }

    console.log(`Player ${playerName} joined room ${roomCode}`);
    return room;
  }

  leaveRoom(playerId: string): void {
    const roomCode = this.playerToRoom.get(playerId);
    if (!roomCode) return;

    const room = this.rooms.get(roomCode);
    if (room) {
      room.removePlayer(playerId);
    }

    this.playerToRoom.delete(playerId);
    console.log(`Player ${playerId} left room ${roomCode}`);
  }

  getRoom(roomCode: string): Room | undefined {
    return this.rooms.get(roomCode.toUpperCase());
  }

  getRoomForPlayer(playerId: string): Room | undefined {
    const roomCode = this.playerToRoom.get(playerId);
    if (!roomCode) return undefined;
    return this.rooms.get(roomCode);
  }

  private onRoomEmpty(roomCode: string): void {
    console.log(`Room ${roomCode} is empty, removing`);
    this.rooms.delete(roomCode);
  }

  private cleanupEmptyRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.isEmpty() || now - room.getCreatedAt() > ROOM_TIMEOUT_MS) {
        console.log(`Cleaning up room ${code}`);
        room.shutdown();
        this.rooms.delete(code);
      }
    }
  }

  shutdown(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    for (const room of this.rooms.values()) {
      room.shutdown();
    }
    this.rooms.clear();
    this.playerToRoom.clear();
  }

  getStats(): { roomCount: number; playerCount: number } {
    let playerCount = 0;
    for (const room of this.rooms.values()) {
      playerCount += room.getPlayerCount();
    }
    return { roomCount: this.rooms.size, playerCount };
  }
}
