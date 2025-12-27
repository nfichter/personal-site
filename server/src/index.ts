import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomManager } from './RoomManager.js';
import type { ClientMessage } from './protocol.js';

const PORT = process.env.PORT || 8080;

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

const roomManager = new RoomManager();

// Track socket to player mapping
const socketToPlayer = new Map<WebSocket, string>();

// Health check endpoint
app.get('/health', (_req, res) => {
  const stats = roomManager.getStats();
  res.json({
    status: 'ok',
    rooms: stats.roomCount,
    players: stats.playerCount,
    uptime: process.uptime(),
  });
});

// Debug endpoint (dev only)
if (process.env.NODE_ENV !== 'production') {
  app.get('/debug', (_req, res) => {
    const stats = roomManager.getStats();
    const rooms: any[] = [];
    
    // Get all rooms info (access private rooms map via RoomManager)
    const roomManagerAny = roomManager as any;
    if (roomManagerAny.rooms) {
      for (const [code, room] of roomManagerAny.rooms) {
        rooms.push({
          code,
          state: room.getState(),
          playerCount: room.getPlayerCount(),
          createdAt: room.getCreatedAt(),
        });
      }
    }
    
    res.json({
      stats,
      rooms,
    });
  });

  // Disconnect simulation endpoint (for testing)
  app.post('/debug/disconnect/:roomCode/:playerId', (req, res) => {
    const { roomCode, playerId } = req.params;
    const room = roomManager.getRoom(roomCode);
    if (room) {
      room.removePlayer(playerId, true); // Mark as disconnect
      res.json({ success: true, message: `Simulated disconnect for player ${playerId}` });
    } else {
      res.status(404).json({ success: false, message: 'Room not found' });
    }
  });
}

// Latency injection middleware (for testing)
app.use((req, res, next) => {
  const latency = req.query.latency;
  if (latency && typeof latency === 'string') {
    const delay = parseInt(latency, 10);
    if (!isNaN(delay) && delay > 0) {
      setTimeout(() => next(), delay);
      return;
    }
  }
  next();
});

// CORS for development
app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  next();
});

wss.on('connection', (socket) => {
  console.log('New connection');

  socket.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString()) as ClientMessage;
      handleMessage(socket, message);
    } catch (err) {
      console.error('Invalid message:', err);
      sendError(socket, 'INVALID_MESSAGE', 'Could not parse message');
    }
  });

  socket.on('close', () => {
    const playerId = socketToPlayer.get(socket);
    if (playerId) {
      const room = roomManager.getRoomForPlayer(playerId);
      if (room) {
        const roomState = room.getState();
        // Only mark as disconnect if game is playing
        room.removePlayer(playerId, roomState === 'PLAYING');
      } else {
        roomManager.leaveRoom(playerId);
      }
      socketToPlayer.delete(socket);
    }
    console.log('Connection closed');
  });

  socket.on('error', (err) => {
    console.error('Socket error:', err);
  });
});

function handleMessage(socket: WebSocket, message: ClientMessage): void {
  const playerId = socketToPlayer.get(socket);

  switch (message.type) {
    case 'CREATE_ROOM': {
      if (playerId) {
        sendError(socket, 'ALREADY_IN_ROOM', 'You are already in a room');
        return;
      }

      const room = roomManager.createRoom(socket, message.playerName, message.mode, message.mapId);
      if (!room) {
        sendError(socket, 'CREATE_FAILED', 'Could not create room');
        return;
      }

      // Find the player that was just added
      const player = Array.from(room['players'].values()).find(
        (p) => p.socket === socket
      );
      if (player) {
        socketToPlayer.set(socket, player.id);
      }
      break;
    }

    case 'JOIN_ROOM': {
      if (playerId) {
        sendError(socket, 'ALREADY_IN_ROOM', 'You are already in a room');
        return;
      }

      const room = roomManager.joinRoom(message.roomCode, socket, message.playerName);
      if (!room) {
        sendError(socket, 'JOIN_FAILED', 'Could not join room. It may be full or not exist.');
        return;
      }

      // Find the player that was just added
      const player = Array.from(room['players'].values()).find(
        (p) => p.socket === socket
      );
      if (player) {
        socketToPlayer.set(socket, player.id);
      }
      break;
    }

    case 'LEAVE_ROOM': {
      if (playerId) {
        const room = roomManager.getRoomForPlayer(playerId);
        if (room) {
          room.removePlayer(playerId, false);
        }
        roomManager.leaveRoom(playerId);
        socketToPlayer.delete(socket);
      }
      break;
    }

    case 'RECONNECT': {
      const room = roomManager.getRoomForPlayer(message.playerId);
      if (room && room.reconnectPlayer(socket, message.playerId, message.reconnectionToken)) {
        socketToPlayer.set(socket, message.playerId);
        console.log(`Player ${message.playerId} reconnected`);
      } else {
        sendError(socket, 'RECONNECT_FAILED', 'Invalid reconnection token or player not found');
      }
      break;
    }

    default: {
      // All other messages require being in a room
      if (!playerId) {
        sendError(socket, 'NOT_IN_ROOM', 'You must join a room first');
        return;
      }

      const room = roomManager.getRoomForPlayer(playerId);
      if (room) {
        room.handleMessage(playerId, message);
      }
      break;
    }
  }
}

function sendError(socket: WebSocket, code: string, message: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'ERROR', code, message }));
  }
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down...');
  roomManager.shutdown();
  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down...');
  roomManager.shutdown();
  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}`);
});
