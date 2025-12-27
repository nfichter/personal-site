// Multiplayer Lobby UI Component
import { GameStateManager, GameStates } from '../gameState';
import { networkManager, type PlayerInfo, type GameMode } from '../network';

const DEFAULT_SERVER_URL = 'ws://localhost:8080';

export class LobbyUI {
  private gameState: GameStateManager;
  private container: HTMLDivElement | null = null;
  private currentScreen: 'main' | 'create' | 'join' | 'waiting' = 'main';
  private playerName: string = '';
  private roomCode: string = '';
  private selectedMode: GameMode = 'freeRoam';
  private selectedMapId: string = '';
  private players: PlayerInfo[] = [];
  private isHost: boolean = false;
  private countdown: number = 0;
  private errorMessage: string = '';
  private chatMessages: Array<{ playerId: string; playerName: string; message: string }> = [];
  private reconnectionTimeout: number = 30; // seconds
  private reconnectionTimer: number | null = null;

  constructor(gameState: GameStateManager) {
    this.gameState = gameState;
    this.selectedMapId = gameState.getMaps()[0]?.id || '';
    this.playerName = this.loadPlayerName();

    // Set up network event handlers
    this.setupNetworkHandlers();
  }

  private loadPlayerName(): string {
    return localStorage.getItem('playerName') || '';
  }

  private savePlayerName(): void {
    localStorage.setItem('playerName', this.playerName);
  }

  private setupNetworkHandlers(): void {
    networkManager.on('playerJoined', (player: PlayerInfo) => {
      console.log('[LobbyUI] playerJoined:', { name: player.name, ready: player.ready, isHost: player.isHost });
      // Only add if not already in the list (prevent duplicates)
      if (!this.players.find((p) => p.id === player.id)) {
        this.players.push(player);
      }
      this.updateWaitingRoom();
    });

    networkManager.on('playerLeft', (playerId: string) => {
      this.players = this.players.filter((p) => p.id !== playerId);
      this.updateWaitingRoom();
    });

    networkManager.on('roomState', (data: { players: PlayerInfo[]; hostId: string }) => {
      console.log('[LobbyUI] roomState received:', data.players.map(p => ({ name: p.name, ready: p.ready, isHost: p.isHost })));
      this.players = data.players;
      const localId = networkManager.getPlayerId();
      const prevIsHost = this.isHost;
      this.isHost = data.players.find((p) => p.id === localId)?.isHost || false;
      console.log('[LobbyUI] isHost updated:', { localId, prevIsHost, newIsHost: this.isHost });
      this.updateWaitingRoom();
    });

    networkManager.on('gameStarting', (countdown: number) => {
      this.countdown = countdown;
      this.gameState.startMultiplayerCountdown();
      this.updateCountdown();
    });

    networkManager.on('gameStarted', () => {
      this.gameState.startMultiplayerGame();
      this.hide();
    });

    networkManager.on('error', (err: { code: string; message: string }) => {
      this.errorMessage = err.message;
      this.showError();
    });

    networkManager.on('disconnected', () => {
      this.errorMessage = 'Disconnected from server';
      this.showError();
    });

    networkManager.on('reconnecting', () => {
      this.startReconnectionTimer();
    });

    networkManager.on('reconnected', () => {
      this.stopReconnectionTimer();
      this.errorMessage = '';
    });

    networkManager.on('reconnectFailed', () => {
      this.stopReconnectionTimer();
      this.errorMessage = 'Failed to reconnect. Returning to menu.';
      setTimeout(() => {
        this.gameState.exitToMenu();
        this.hide();
      }, 2000);
    });

    networkManager.on('playerDisconnected', (data: { playerId: string; playerName: string }) => {
      this.showToast(`${data.playerName} disconnected`);
    });

    networkManager.on('playerReconnected', (data: { playerId: string; playerName: string }) => {
      this.showToast(`${data.playerName} reconnected`);
    });

    networkManager.on('chat', (data: { playerId: string; playerName: string; message: string }) => {
      this.chatMessages.push(data);
      // Keep only last 10 messages
      if (this.chatMessages.length > 10) {
        this.chatMessages.shift();
      }
      this.updateWaitingRoom();
    });
  }

  private startReconnectionTimer(): void {
    this.reconnectionTimeout = 30;
    if (this.reconnectionTimer !== null) {
      clearInterval(this.reconnectionTimer);
    }
    this.reconnectionTimer = window.setInterval(() => {
      this.reconnectionTimeout--;
      if (this.currentScreen === 'waiting') {
        this.updateReconnectionOverlay();
      }
      if (this.reconnectionTimeout <= 0) {
        this.stopReconnectionTimer();
      }
    }, 1000);
  }

  private stopReconnectionTimer(): void {
    if (this.reconnectionTimer !== null) {
      clearInterval(this.reconnectionTimer);
      this.reconnectionTimer = null;
    }
    this.reconnectionTimeout = 30;
  }

  private showToast(message: string): void {
    // Create toast notification
    const toast = document.createElement('div');
    toast.className = 'toast-notification';
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('show');
    }, 10);

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => {
        document.body.removeChild(toast);
      }, 300);
    }, 3000);
  }

  show(): void {
    if (!this.container) {
      this.createUI();
    }
    this.currentScreen = 'main';
    this.render();
    this.container!.classList.remove('hidden');
  }

  hide(): void {
    if (this.container) {
      this.container.classList.add('hidden');
    }
  }

  private createUI(): void {
    this.container = document.createElement('div');
    this.container.id = 'lobby-ui';
    this.container.className = 'menu-screen';
    document.getElementById('game-ui')?.appendChild(this.container);
  }

  private render(): void {
    if (!this.container) return;

    switch (this.currentScreen) {
      case 'main':
        this.renderMainScreen();
        break;
      case 'create':
        this.renderCreateScreen();
        break;
      case 'join':
        this.renderJoinScreen();
        break;
      case 'waiting':
        this.renderWaitingRoom();
        break;
    }
  }

  private renderMainScreen(): void {
    this.container!.innerHTML = `
      <h1 class="menu-title">MULTIPLAYER</h1>
      <p class="menu-subtitle">Play with friends</p>

      <div class="lobby-form">
        <input
          type="text"
          id="player-name"
          class="lobby-input"
          placeholder="Your Name"
          value="${this.playerName}"
          maxlength="16"
        />
      </div>

      <div class="lobby-buttons">
        <button id="lobby-btn-create" class="menu-button">Create Room</button>
        <button id="lobby-btn-join" class="menu-button secondary">Join Room</button>
        <button id="lobby-btn-back-main" class="menu-button tertiary">Back</button>
      </div>

      ${this.errorMessage ? `<p class="error-message">${this.errorMessage}</p>` : ''}
    `;

    this.addStyles();

    // Event handlers - use container-scoped queries
    this.container!.querySelector('#player-name')?.addEventListener('input', (e) => {
      this.playerName = (e.target as HTMLInputElement).value;
    });

    this.container!.querySelector('#lobby-btn-create')?.addEventListener('click', () => {
      if (!this.validateName()) return;
      this.savePlayerName();
      this.currentScreen = 'create';
      this.render();
    });

    this.container!.querySelector('#lobby-btn-join')?.addEventListener('click', () => {
      if (!this.validateName()) return;
      this.savePlayerName();
      this.currentScreen = 'join';
      this.render();
    });

    this.container!.querySelector('#lobby-btn-back-main')?.addEventListener('click', () => {
      this.gameState.exitToMenu();
      this.hide();
    });
  }

  private renderCreateScreen(): void {
    const maps = this.gameState.getMaps();

    this.container!.innerHTML = `
      <h1 class="menu-title">CREATE ROOM</h1>

      <div class="lobby-form">
        <label>Game Mode</label>
        <div class="mode-select">
          <button
            class="mode-btn ${this.selectedMode === 'freeRoam' ? 'active' : ''}"
            data-mode="freeRoam"
          >Free Roam</button>
          <button
            class="mode-btn ${this.selectedMode === 'racing' ? 'active' : ''}"
            data-mode="racing"
          >Racing</button>
        </div>

        <label>Select Map</label>
        <select id="map-select" class="lobby-input">
          ${maps.map((m) => `<option value="${m.id}" ${m.id === this.selectedMapId ? 'selected' : ''}>${m.name}</option>`).join('')}
        </select>
      </div>

      <div class="lobby-buttons">
        <button id="lobby-btn-create-room" class="menu-button">Create</button>
        <button id="lobby-btn-back-create" class="menu-button tertiary">Back</button>
      </div>

      ${this.errorMessage ? `<p class="error-message">${this.errorMessage}</p>` : ''}
    `;

    // Event handlers - use container-scoped queries
    this.container!.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = (btn as HTMLElement).dataset.mode as GameMode;
        this.render();
      });
    });

    this.container!.querySelector('#map-select')?.addEventListener('change', (e) => {
      this.selectedMapId = (e.target as HTMLSelectElement).value;
    });

    this.container!.querySelector('#lobby-btn-create-room')?.addEventListener('click', async () => {
      await this.createRoom();
    });

    this.container!.querySelector('#lobby-btn-back-create')?.addEventListener('click', () => {
      this.currentScreen = 'main';
      this.render();
    });
  }

  private renderJoinScreen(): void {
    this.container!.innerHTML = `
      <h1 class="menu-title">JOIN ROOM</h1>

      <div class="lobby-form">
        <label>Room Code</label>
        <input
          type="text"
          id="room-code"
          class="lobby-input room-code-input"
          placeholder="ABCD"
          value="${this.roomCode}"
          maxlength="4"
        />
      </div>

      <div class="lobby-buttons">
        <button id="lobby-btn-join-room" class="menu-button">Join</button>
        <button id="lobby-btn-back-join" class="menu-button tertiary">Back</button>
      </div>

      ${this.errorMessage ? `<p class="error-message">${this.errorMessage}</p>` : ''}
    `;

    // Event handlers - use container-scoped queries
    const input = this.container!.querySelector('#room-code') as HTMLInputElement;
    input?.addEventListener('input', (e) => {
      this.roomCode = (e.target as HTMLInputElement).value.toUpperCase();
      input.value = this.roomCode;
    });

    this.container!.querySelector('#lobby-btn-join-room')?.addEventListener('click', async () => {
      await this.joinRoom();
    });

    this.container!.querySelector('#lobby-btn-back-join')?.addEventListener('click', () => {
      this.currentScreen = 'main';
      this.render();
    });
  }

  private renderWaitingRoom(): void {
    const roomCode = networkManager.getRoomCode();
    const roomInfo = networkManager.getRoomInfo();
    const isReconnecting = networkManager.getIsReconnecting();
    const networkQuality = networkManager.getNetworkQuality();

    this.container!.innerHTML = `
      <h1 class="menu-title">ROOM ${roomCode}</h1>
      <p class="menu-subtitle">${roomInfo?.mode === 'racing' ? 'Racing' : 'Free Roam'} - ${this.getMapName(roomInfo?.mapId || '')}</p>

      <div class="room-code-section">
        <label>Room Code</label>
        <div class="room-code-display">
          <span class="room-code-text">${roomCode}</span>
          <button id="btn-copy-code" class="copy-button" title="Copy room code">📋</button>
        </div>
      </div>

      ${isReconnecting ? this.renderReconnectionOverlay() : ''}

      <div class="player-list">
        <h3>Players (${this.players.length}/4)</h3>
        ${this.players
          .map(
            (p) => `
          <div class="player-item ${p.ready ? 'ready' : ''}">
            <span class="player-color" style="background: rgb(${p.carColor.map((c) => Math.floor(c * 255)).join(',')})"></span>
            <span class="player-name">${p.name}${p.isHost ? ' (Host)' : ''}</span>
            <span class="player-status">${p.ready ? '✓ Ready' : 'Waiting...'}</span>
            ${this.isHost && !p.isHost ? `<button class="kick-button" data-player-id="${p.id}" title="Kick player">✕</button>` : ''}
          </div>
        `
          )
          .join('')}
      </div>

      ${this.chatMessages.length > 0 ? `
        <div class="chat-display">
          <h3>Chat</h3>
          <div class="chat-messages">
            ${this.chatMessages.map((msg) => `
              <div class="chat-message">
                <span class="chat-player">${msg.playerName}:</span>
                <span class="chat-text">${msg.message}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="network-info">
        <span class="ping-display">Ping: ${networkQuality.latency}ms</span>
        <span class="quality-indicator quality-${networkQuality.quality}">${networkQuality.quality.toUpperCase()}</span>
      </div>

      <div class="lobby-buttons">
        ${
          this.isHost
            ? `<button id="btn-start" class="menu-button" ${this.canStart() ? '' : 'disabled'} style="cursor: pointer;">Start Game</button>`
            : `<button id="btn-ready" class="menu-button" style="cursor: pointer;">${this.isReady() ? 'Not Ready' : 'Ready!'}</button>`
        }
        <button id="btn-leave" class="menu-button tertiary">Leave</button>
      </div>
    `;

    // Event handlers using event delegation on container for robustness
    const lobbyButtons = this.container!.querySelector('.lobby-buttons');
    console.log('[LobbyUI] lobby-buttons container:', lobbyButtons, 'isHost:', this.isHost);

    if (lobbyButtons) {
      lobbyButtons.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        console.log('[LobbyUI] Button container click, target:', target.id, target.tagName);

        if (target.id === 'btn-start') {
          console.log('[LobbyUI] Start Game clicked via delegation');
          networkManager.startGame();
        } else if (target.id === 'btn-ready') {
          console.log('[LobbyUI] Ready clicked via delegation');
          networkManager.readyUp();
        } else if (target.id === 'btn-leave') {
          console.log('[LobbyUI] Leave clicked via delegation');
          networkManager.leaveRoom();
          this.currentScreen = 'main';
          this.render();
        }
      });
    }

    // Also keep direct handlers as backup
    const startBtn = document.getElementById('btn-start') as HTMLButtonElement | null;
    if (startBtn) {
      startBtn.onclick = () => {
        console.log('[LobbyUI] Start Game direct onclick');
        networkManager.startGame();
      };
    }

    document.getElementById('btn-copy-code')?.addEventListener('click', () => {
      if (roomCode) {
        navigator.clipboard.writeText(roomCode).then(() => {
          this.showToast('Room code copied!');
        });
      }
    });

    // Kick player buttons
    document.querySelectorAll('.kick-button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const playerId = (btn as HTMLElement).dataset['playerId'];
        if (playerId && this.isHost) {
          // Send kick message (would need server support)
          this.showToast('Kick functionality requires server support');
        }
      });
    });

    // Return to menu button during reconnection
    document.getElementById('btn-return-menu')?.addEventListener('click', () => {
      networkManager.disconnect();
      this.stopReconnectionTimer();
      this.gameState.exitToMenu();
      this.hide();
    });
  }

  private renderReconnectionOverlay(): string {
    return `
      <div class="reconnection-overlay">
        <h2>Reconnecting...</h2>
        <p>Attempting to reconnect to server</p>
        <div class="reconnection-timer">${this.reconnectionTimeout}s remaining</div>
        <button id="btn-return-menu" class="menu-button tertiary">Return to Menu</button>
      </div>
    `;
  }

  private updateReconnectionOverlay(): void {
    const overlay = this.container!.querySelector('.reconnection-overlay');
    if (overlay) {
      const timer = overlay.querySelector('.reconnection-timer');
      if (timer) {
        timer.textContent = `${this.reconnectionTimeout}s remaining`;
      }
    }
  }

  private updateWaitingRoom(): void {
    if (this.currentScreen === 'waiting') {
      this.renderWaitingRoom();
    }
  }

  private updateCountdown(): void {
    if (this.countdown > 0) {
      this.container!.innerHTML = `
        <h1 class="countdown-number">${this.countdown}</h1>
        <p class="menu-subtitle">Get Ready!</p>
      `;
    }
  }

  private showError(): void {
    this.render();
    // Clear error after 5 seconds
    setTimeout(() => {
      this.errorMessage = '';
      this.render();
    }, 5000);
  }

  private validateName(): boolean {
    if (!this.playerName.trim()) {
      this.errorMessage = 'Please enter your name';
      this.render();
      return false;
    }
    return true;
  }

  private async createRoom(): Promise<void> {
    this.errorMessage = '';

    try {
      // Connect to server if not connected
      if (!networkManager.isConnected()) {
        await networkManager.connect(DEFAULT_SERVER_URL);
      }

      // Create room
      const roomInfo = await networkManager.createRoom(
        this.playerName,
        this.selectedMode,
        this.selectedMapId
      );

      this.players = roomInfo.players;
      this.isHost = true;
      this.gameState.selectMap(this.selectedMapId);
      this.currentScreen = 'waiting';
      this.render();
    } catch (err) {
      this.errorMessage = (err as Error).message || 'Failed to create room';
      this.render();
    }
  }

  private async joinRoom(): Promise<void> {
    if (!this.roomCode || this.roomCode.length !== 4) {
      this.errorMessage = 'Please enter a 4-character room code';
      this.render();
      return;
    }

    this.errorMessage = '';

    try {
      // Connect to server if not connected
      if (!networkManager.isConnected()) {
        await networkManager.connect(DEFAULT_SERVER_URL);
      }

      // Join room
      const roomInfo = await networkManager.joinRoom(this.roomCode, this.playerName);

      this.players = roomInfo.players;
      this.isHost = false;
      this.gameState.selectMap(roomInfo.mapId);
      this.currentScreen = 'waiting';
      this.render();
    } catch (err) {
      this.errorMessage = (err as Error).message || 'Failed to join room';
      this.render();
    }
  }

  private isReady(): boolean {
    const localId = networkManager.getPlayerId();
    const localPlayer = this.players.find((p) => p.id === localId);
    return localPlayer?.ready || false;
  }

  private canStart(): boolean {
    if (this.players.length < 1) return false;
    if (this.players.length === 1) return true; // Solo testing
    const allReady = this.players.every((p) => p.ready || p.isHost);
    console.log('[LobbyUI] canStart check:', {
      playerCount: this.players.length,
      players: this.players.map(p => ({ name: p.name, ready: p.ready, isHost: p.isHost })),
      allReady
    });
    return allReady;
  }

  private getMapName(mapId: string): string {
    const map = this.gameState.getMaps().find((m) => m.id === mapId);
    return map?.name || 'Unknown Map';
  }

  private addStyles(): void {
    if (document.getElementById('lobby-styles')) return;

    const style = document.createElement('style');
    style.id = 'lobby-styles';
    style.textContent = `
      .lobby-form {
        display: flex;
        flex-direction: column;
        gap: 1rem;
        margin-bottom: 2rem;
        width: 300px;
      }

      .lobby-form label {
        color: #4cc9f0;
        font-size: 0.9rem;
        text-transform: uppercase;
        letter-spacing: 0.1em;
      }

      .lobby-input {
        background: rgba(255, 255, 255, 0.1);
        border: 2px solid rgba(255, 255, 255, 0.2);
        color: white;
        padding: 0.8rem 1rem;
        font-family: 'Orbitron', sans-serif;
        font-size: 1rem;
        border-radius: 4px;
        outline: none;
        transition: border-color 0.2s;
      }

      .lobby-input:focus {
        border-color: #ff6b35;
      }

      .room-code-input {
        text-align: center;
        font-size: 2rem;
        letter-spacing: 0.5em;
        text-transform: uppercase;
      }

      .lobby-buttons {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        position: relative;
        z-index: 10000;
      }

      .lobby-buttons .menu-button {
        pointer-events: auto !important;
        position: relative;
        z-index: 10001;
      }

      #lobby-ui {
        z-index: 9999;
      }

      .menu-button.secondary {
        background: linear-gradient(135deg, #4cc9f0 0%, #3a9fc4 100%);
        box-shadow: 0 4px 0 #2a7a9a, 0 6px 20px rgba(76, 201, 240, 0.3);
      }

      .menu-button.tertiary {
        background: rgba(255, 255, 255, 0.1);
        box-shadow: none;
      }

      .menu-button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .mode-select {
        display: flex;
        gap: 0.5rem;
      }

      .mode-btn {
        flex: 1;
        padding: 0.8rem;
        background: rgba(255, 255, 255, 0.1);
        border: 2px solid rgba(255, 255, 255, 0.2);
        color: white;
        font-family: 'Orbitron', sans-serif;
        cursor: pointer;
        border-radius: 4px;
        transition: all 0.2s;
      }

      .mode-btn.active {
        background: rgba(255, 107, 53, 0.3);
        border-color: #ff6b35;
      }

      .player-list {
        background: rgba(0, 0, 0, 0.3);
        border-radius: 8px;
        padding: 1rem;
        margin-bottom: 2rem;
        min-width: 300px;
      }

      .player-list h3 {
        color: #4cc9f0;
        margin-bottom: 1rem;
        font-size: 0.9rem;
        text-transform: uppercase;
        letter-spacing: 0.1em;
      }

      .player-item {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.5rem;
        border-radius: 4px;
        margin-bottom: 0.5rem;
        background: rgba(255, 255, 255, 0.05);
      }

      .player-item.ready {
        background: rgba(76, 201, 240, 0.1);
      }

      .player-color {
        width: 12px;
        height: 12px;
        border-radius: 50%;
      }

      .player-name {
        flex: 1;
        color: white;
      }

      .player-status {
        font-size: 0.8rem;
        color: #888;
      }

      .player-item.ready .player-status {
        color: #4cc9f0;
      }

      .error-message {
        color: #ff6b6b;
        margin-top: 1rem;
        font-size: 0.9rem;
      }

      .countdown-number {
        font-size: 8rem;
        color: #ff6b35;
        text-shadow: 0 0 50px rgba(255, 107, 53, 0.5);
        animation: countdownPulse 1s ease-in-out infinite;
      }

      @keyframes countdownPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.1); }
      }

      .room-code-section {
        margin-bottom: 1.5rem;
      }

      .room-code-section label {
        color: white;
        font-size: 0.9rem;
        text-transform: uppercase;
        letter-spacing: 0.1em;
      }

      .room-code-display {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }

      .room-code-text {
        flex: 1;
        background: rgba(255, 255, 255, 0.1);
        border: 2px solid rgba(255, 255, 255, 0.2);
        color: white;
        padding: 0.8rem 1rem;
        font-family: 'Orbitron', sans-serif;
        font-size: 1.5rem;
        letter-spacing: 0.3em;
        text-align: center;
        border-radius: 4px;
      }

      .copy-button {
        background: rgba(76, 201, 240, 0.2);
        border: 2px solid #4cc9f0;
        color: #4cc9f0;
        padding: 0.8rem 1rem;
        font-size: 1.2rem;
        cursor: pointer;
        border-radius: 4px;
        transition: all 0.2s;
      }

      .copy-button:hover {
        background: rgba(76, 201, 240, 0.3);
      }

      .kick-button {
        background: rgba(255, 107, 53, 0.2);
        border: 1px solid #ff6b35;
        color: #ff6b35;
        padding: 0.25rem 0.5rem;
        font-size: 0.8rem;
        cursor: pointer;
        border-radius: 4px;
        margin-left: auto;
      }

      .kick-button:hover {
        background: rgba(255, 107, 53, 0.3);
      }

      .reconnection-overlay {
        background: rgba(0, 0, 0, 0.9);
        border: 2px solid #ff6b35;
        border-radius: 8px;
        padding: 2rem;
        margin-bottom: 1.5rem;
        text-align: center;
      }

      .reconnection-overlay h2 {
        color: #ff6b35;
        margin-bottom: 0.5rem;
      }

      .reconnection-timer {
        color: #4cc9f0;
        font-size: 1.5rem;
        margin: 1rem 0;
      }

      .chat-display {
        background: rgba(0, 0, 0, 0.3);
        border-radius: 8px;
        padding: 1rem;
        margin-bottom: 1rem;
        max-height: 150px;
        overflow-y: auto;
      }

      .chat-display h3 {
        color: #4cc9f0;
        margin-bottom: 0.5rem;
        font-size: 0.9rem;
        text-transform: uppercase;
      }

      .chat-message {
        color: rgba(255, 255, 255, 0.8);
        font-size: 0.85rem;
        margin-bottom: 0.25rem;
      }

      .chat-player {
        color: #4cc9f0;
        font-weight: bold;
      }

      .network-info {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 0.5rem 1rem;
        background: rgba(0, 0, 0, 0.3);
        border-radius: 4px;
        margin-bottom: 1rem;
      }

      .ping-display {
        color: rgba(255, 255, 255, 0.8);
        font-size: 0.9rem;
      }

      .quality-indicator {
        padding: 0.25rem 0.75rem;
        border-radius: 4px;
        font-size: 0.8rem;
        font-weight: bold;
        text-transform: uppercase;
      }

      .quality-good {
        background: rgba(46, 204, 113, 0.3);
        color: #2ecc71;
      }

      .quality-fair {
        background: rgba(241, 196, 15, 0.3);
        color: #f1c40f;
      }

      .quality-poor {
        background: rgba(231, 76, 60, 0.3);
        color: #e74c3c;
      }

      .toast-notification {
        position: fixed;
        top: 20px;
        right: 20px;
        background: rgba(0, 0, 0, 0.9);
        border: 2px solid #4cc9f0;
        color: white;
        padding: 1rem 1.5rem;
        border-radius: 4px;
        font-family: 'Orbitron', sans-serif;
        z-index: 10000;
        opacity: 0;
        transform: translateX(100%);
        transition: all 0.3s ease;
      }

      .toast-notification.show {
        opacity: 1;
        transform: translateX(0);
      }
    `;
    document.head.appendChild(style);
  }
}
