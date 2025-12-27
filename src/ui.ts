// UI Manager for Menus

import { GameStates, GameStateManager } from './gameState';
import type { GameState, ActiveEffect, TrackInfo, Vec3 } from './types';
import type { Car } from './car';
import { LobbyUI } from './multiplayer/LobbyUI';

export class UIManager {
  private gameState: GameStateManager;
  private container: HTMLDivElement | null = null;
  private lobbyUI: LobbyUI | null = null;
  private playerNameLabels: Map<string, HTMLDivElement> = new Map();

  constructor(gameState: GameStateManager) {
    this.gameState = gameState;
    this.createUI();
    
    // Listen for state changes
    gameState.onStateChange((oldState, newState) => {
      this.updateUI(newState);
    });
  }

  private createUI(): void {
    // Create UI container
    this.container = document.createElement('div');
    this.container.id = 'game-ui';
    this.container.innerHTML = `
      <style>
        #game-ui {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          pointer-events: none;
          font-family: 'Orbitron', sans-serif;
        }
        
        .menu-screen {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          background: linear-gradient(180deg, rgba(10, 15, 30, 0.95) 0%, rgba(20, 30, 50, 0.9) 100%);
          pointer-events: auto;
          opacity: 1;
          transition: opacity 0.3s ease;
        }
        
        .menu-screen.hidden {
          opacity: 0;
          pointer-events: none;
        }
        
        .menu-title {
          font-family: 'Bangers', cursive;
          font-size: clamp(3rem, 10vw, 6rem);
          color: #ff6b35;
          text-shadow: 
            4px 4px 0 #1a1a2e,
            -2px -2px 0 #ffdd00,
            6px 6px 15px rgba(0,0,0,0.5);
          letter-spacing: 0.1em;
          margin-bottom: 0.5rem;
          animation: titlePulse 2s ease-in-out infinite;
        }
        
        @keyframes titlePulse {
          0%, 100% { transform: scale(1) rotate(-1deg); }
          50% { transform: scale(1.02) rotate(1deg); }
        }
        
        .menu-subtitle {
          font-size: 1rem;
          color: #4cc9f0;
          letter-spacing: 0.4em;
          text-transform: uppercase;
          margin-bottom: 3rem;
        }
        
        .menu-button {
          background: linear-gradient(135deg, #ff6b35 0%, #f7931e 100%);
          border: none;
          color: white;
          padding: 1rem 3rem;
          font-family: 'Orbitron', sans-serif;
          font-size: 1.1rem;
          font-weight: 700;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          cursor: pointer;
          border-radius: 4px;
          margin: 0.5rem;
          transition: all 0.2s ease;
          box-shadow: 
            0 4px 0 #c44d1c,
            0 6px 20px rgba(255, 107, 53, 0.3);
          position: relative;
          overflow: hidden;
        }
        
        .menu-button::before {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 100%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent);
          transition: left 0.5s ease;
        }
        
        .menu-button:hover {
          transform: translateY(-2px);
          box-shadow: 
            0 6px 0 #c44d1c,
            0 10px 30px rgba(255, 107, 53, 0.4);
        }
        
        .menu-button:hover::before {
          left: 100%;
        }
        
        .menu-button:active {
          transform: translateY(2px);
          box-shadow: 
            0 2px 0 #c44d1c,
            0 4px 15px rgba(255, 107, 53, 0.3);
        }
        
        .map-select-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2rem;
        }
        
        .map-grid {
          display: flex;
          gap: 1.5rem;
          flex-wrap: wrap;
          justify-content: center;
          max-width: 800px;
        }
        
        .map-card {
          background: rgba(30, 40, 60, 0.9);
          border: 3px solid #2a3a5a;
          border-radius: 12px;
          padding: 1.5rem;
          width: 220px;
          cursor: pointer;
          transition: all 0.2s ease;
          text-align: center;
        }
        
        .map-card:hover {
          border-color: #4cc9f0;
          transform: translateY(-5px);
          box-shadow: 0 10px 30px rgba(76, 201, 240, 0.2);
        }
        
        .map-card.selected {
          border-color: #ff6b35;
          background: rgba(255, 107, 53, 0.1);
        }
        
        .map-preview {
          width: 100%;
          height: 120px;
          background: linear-gradient(135deg, #1a4a1a 0%, #0d2d0d 100%);
          border-radius: 8px;
          margin-bottom: 1rem;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          overflow: hidden;
        }
        
        .map-preview::after {
          content: '';
          position: absolute;
          width: 30px;
          height: 20px;
          background: #cc1a1a;
          border-radius: 4px;
          box-shadow: 2px 2px 0 #8a0000;
        }
        
        .map-name {
          font-size: 1.1rem;
          font-weight: 700;
          color: #fff;
          margin-bottom: 0.5rem;
        }
        
        .map-description {
          font-size: 0.75rem;
          color: #8899aa;
          line-height: 1.4;
        }
        
        .back-button {
          background: rgba(60, 70, 90, 0.8);
          box-shadow: 
            0 4px 0 #2a3040,
            0 6px 20px rgba(0, 0, 0, 0.3);
        }
        
        .back-button:hover {
          box-shadow: 
            0 6px 0 #2a3040,
            0 10px 30px rgba(0, 0, 0, 0.4);
        }
        
        .hud {
          position: absolute;
          bottom: 2rem;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          gap: 2rem;
          pointer-events: none;
          flex-wrap: wrap;
          justify-content: center;
        }
        
        .hud.hidden {
          display: none;
        }
        
        .hud-item {
          background: rgba(10, 15, 25, 0.85);
          border: 2px solid #2a3a5a;
          border-radius: 8px;
          padding: 0.75rem 1.5rem;
          text-align: center;
        }
        
        .hud-label {
          font-size: 0.65rem;
          color: #6688aa;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          margin-bottom: 0.25rem;
        }
        
        .hud-value {
          font-size: 1.5rem;
          font-weight: 700;
          color: #4cc9f0;
        }
        
        .build-progress {
          position: absolute;
          top: 2rem;
          left: 2rem;
          background: rgba(10, 15, 25, 0.9);
          border: 2px solid #2a3a5a;
          border-radius: 8px;
          padding: 1rem;
          min-width: 200px;
          pointer-events: none;
        }
        
        .build-progress.hidden {
          display: none;
        }
        
        .progress-bar {
          width: 100%;
          height: 20px;
          background: rgba(40, 50, 60, 0.8);
          border-radius: 4px;
          overflow: hidden;
          margin-top: 0.5rem;
        }
        
        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #ff6b35 0%, #f7931e 100%);
          transition: width 0.3s ease;
          border-radius: 4px;
        }
        
        .powerup-indicators {
          position: absolute;
          top: 2rem;
          right: 2rem;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          pointer-events: none;
        }
        
        .powerup-indicators.hidden {
          display: none;
        }
        
        .powerup-icon {
          background: rgba(10, 15, 25, 0.9);
          border: 2px solid #2a3a5a;
          border-radius: 6px;
          padding: 0.5rem 0.75rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          min-width: 120px;
        }
        
        .powerup-name {
          font-size: 0.7rem;
          font-weight: 700;
          color: #fff;
          flex: 1;
        }
        
        .powerup-timer {
          font-size: 0.65rem;
          color: #4cc9f0;
          font-weight: 700;
        }
        
        .track-hud {
          position: absolute;
          top: 2rem;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          gap: 1rem;
          pointer-events: none;
        }
        
        .track-hud.hidden {
          display: none;
        }
        
        .checkpoint-arrow {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          pointer-events: none;
          z-index: 100;
          transition: opacity 0.3s ease;
        }
        
        .checkpoint-arrow.hidden {
          display: none;
        }
        
        .checkpoint-arrow svg {
          filter: drop-shadow(0 0 8px rgba(76, 201, 240, 0.8));
        }
        
        .player-name-label {
          position: absolute;
          pointer-events: none;
          z-index: 200;
          font-size: 0.9rem;
          font-weight: 700;
          text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
          white-space: nowrap;
          transform: translate(-50%, -100%);
          padding: 0.25rem 0.5rem;
          background: rgba(0, 0, 0, 0.6);
          border-radius: 4px;
          border: 1px solid rgba(255, 255, 255, 0.3);
        }
        
        .race-finish {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.85);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }
        
        .race-finish.hidden {
          display: none;
        }
        
        .race-finish-content {
          background: rgba(10, 15, 25, 0.95);
          border: 3px solid #4cc9f0;
          border-radius: 12px;
          padding: 3rem;
          text-align: center;
          min-width: 400px;
          box-shadow: 0 0 30px rgba(76, 201, 240, 0.5);
        }
        
        .race-finish-title {
          font-size: 2.5rem;
          font-weight: 700;
          color: #4cc9f0;
          margin-bottom: 2rem;
          text-shadow: 0 0 20px rgba(76, 201, 240, 0.8);
        }
        
        .race-results {
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          margin-bottom: 2rem;
        }
        
        .result-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 1rem;
          background: rgba(40, 50, 60, 0.6);
          border-radius: 8px;
        }
        
        .result-label {
          font-size: 1rem;
          color: #6688aa;
          font-weight: 700;
        }
        
        .result-value {
          font-size: 1.5rem;
          color: #4cc9f0;
          font-weight: 700;
        }
        
        .race-finish-buttons {
          display: flex;
          gap: 1rem;
          justify-content: center;
        }
        
        .track-info {
          background: rgba(10, 15, 25, 0.9);
          border: 2px solid #2a3a5a;
          border-radius: 8px;
          padding: 0.75rem 1.25rem;
          text-align: center;
        }
        
        .track-label {
          font-size: 0.6rem;
          color: #6688aa;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          margin-bottom: 0.25rem;
        }
        
        .track-value {
          font-size: 1.1rem;
          font-weight: 700;
          color: #4cc9f0;
        }
        
        .checkpoint-indicator {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        
        .checkpoint-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: rgba(100, 100, 120, 0.5);
          border: 1px solid #2a3a5a;
        }
        
        .checkpoint-dot.active {
          background: #4cc9f0;
          border-color: #4cc9f0;
          box-shadow: 0 0 8px rgba(76, 201, 240, 0.6);
        }
        
        .checkpoint-dot.completed {
          background: #00cc4d;
          border-color: #00cc4d;
        }
        
        .controls-overlay {
          position: absolute;
          bottom: 6rem;
          left: 50%;
          transform: translateX(-50%);
          color: rgba(255,255,255,0.5);
          font-size: 0.7rem;
          letter-spacing: 0.15em;
          text-align: center;
        }
        
        .controls-overlay.hidden {
          display: none;
        }
        
        .pause-hint {
          position: absolute;
          top: 1.5rem;
          right: 1.5rem;
          color: rgba(255,255,255,0.4);
          font-size: 0.65rem;
          letter-spacing: 0.1em;
        }
        
        .pause-hint.hidden {
          display: none;
        }
        
        .player-select {
          background: rgba(60, 70, 90, 0.8) !important;
          box-shadow: 
            0 4px 0 #2a3040,
            0 6px 20px rgba(0, 0, 0, 0.3);
        }
        
        .player-select.selected {
          background: linear-gradient(135deg, #ff6b35 0%, #f7931e 100%) !important;
          box-shadow: 
            0 4px 0 #c44d1c,
            0 6px 20px rgba(255, 107, 53, 0.3);
        }
        
        .hud-p1 {
          position: absolute;
          left: 0;
          width: 50%;
          pointer-events: none;
        }
        
        .hud-p2 {
          position: absolute;
          right: 0;
          width: 50%;
          pointer-events: none;
        }
        
        .hud-p1.hidden,
        .hud-p2.hidden {
          display: none;
        }
      </style>
      
      <!-- Main Menu -->
      <div id="main-menu" class="menu-screen">
        <h1 class="menu-title">SUPERSONIC RC</h1>
        <p class="menu-subtitle">LEGO Racing Experience</p>
        <button class="menu-button" id="btn-play">Solo Play</button>
        <button class="menu-button" id="btn-multiplayer" style="background: linear-gradient(135deg, #4cc9f0 0%, #2a8cc0 100%);">Multiplayer</button>
        <button class="menu-button" id="btn-editor" style="background: linear-gradient(135deg, #7b68ee 0%, #5a4fcf 100%);">Create Map</button>
      </div>
      
      <!-- Map Selection -->
      <div id="map-select" class="menu-screen hidden">
        <h2 class="menu-title" style="font-size: clamp(2rem, 6vw, 3.5rem);">Choose Your Track</h2>
        <div class="map-select-container">
          <div class="map-grid" id="map-grid"></div>
          <div style="display: flex; gap: 1rem; margin-top: 1rem;">
            <button class="menu-button back-button" id="btn-back">Back</button>
            <button class="menu-button" id="btn-start">Start Race</button>
          </div>
        </div>
      </div>
      
      <!-- In-Game HUD -->
      <div id="game-hud" class="hud hidden">
        <div class="hud-item">
          <div class="hud-label">Speed</div>
          <div class="hud-value" id="speed-value">0</div>
        </div>
        <div class="hud-item">
          <div class="hud-label">Bricks</div>
          <div class="hud-value" id="bricks-value">0</div>
        </div>
      </div>
      
      <!-- Build Progress -->
      <div id="build-progress" class="build-progress hidden">
        <div style="font-size: 0.75rem; color: #4cc9f0; font-weight: 700; margin-bottom: 0.25rem;">
          BUILD PROGRESS
        </div>
        <div style="font-size: 0.9rem; color: #fff;">
          <span id="build-count">0</span> / 50 bricks
        </div>
        <div class="progress-bar">
          <div class="progress-fill" id="progress-fill" style="width: 0%"></div>
        </div>
      </div>
      
      <!-- Powerup Indicators -->
      <div id="powerup-indicators" class="powerup-indicators hidden"></div>
      
      <!-- Track Mode HUD -->
      <div id="track-hud" class="track-hud hidden">
        <div class="track-info">
          <div class="track-label">Lap</div>
          <div class="track-value" id="lap-value">1 / 3</div>
        </div>
        <div class="track-info">
          <div class="track-label">Lap Time</div>
          <div class="track-value" id="lap-time-value">0.0s</div>
        </div>
        <div class="track-info">
          <div class="track-label">Best</div>
          <div class="track-value" id="best-lap-value">--</div>
        </div>
        <div class="track-info">
          <div class="track-label">Checkpoint</div>
          <div class="checkpoint-indicator" id="checkpoint-indicator"></div>
        </div>
      </div>
      
      <!-- Checkpoint Arrow -->
      <div id="checkpoint-arrow" class="checkpoint-arrow hidden">
        <svg width="60" height="60" viewBox="0 0 60 60">
          <path d="M30 10 L50 40 L35 40 L35 50 L25 50 L25 40 L10 40 Z" fill="#4cc9f0" stroke="#fff" stroke-width="2"/>
        </svg>
      </div>
      
      <!-- Race Finish Screen -->
      <div id="race-finish" class="race-finish hidden">
        <div class="race-finish-content">
          <h2 class="race-finish-title">RACE COMPLETE!</h2>
          <div class="race-results">
            <div class="result-item">
              <div class="result-label">Total Time</div>
              <div class="result-value" id="finish-total-time">0.0s</div>
            </div>
            <div class="result-item">
              <div class="result-label">Best Lap</div>
              <div class="result-value" id="finish-best-lap">--</div>
            </div>
            <div class="result-item">
              <div class="result-label">Laps Completed</div>
              <div class="result-value" id="finish-laps">0</div>
            </div>
          </div>
          <div class="race-finish-buttons">
            <button class="menu-button" id="btn-race-again">Race Again</button>
            <button class="menu-button" id="btn-finish-menu">Back to Menu</button>
          </div>
        </div>
      </div>
      
      <div id="controls-hint" class="controls-overlay hidden">
        WASD or Arrow Keys to drive • Space to brake • ESC for menu
      </div>
      
      <div id="pause-hint" class="pause-hint hidden">
        ESC to pause
      </div>
      
      <!-- Pause Menu -->
      <div id="pause-menu" class="menu-screen hidden">
        <h2 class="menu-title" style="font-size: clamp(2rem, 6vw, 4rem);">PAUSED</h2>
        <div style="display: flex; flex-direction: column; gap: 1rem; margin-top: 2rem;">
          <button class="menu-button" id="btn-resume">Resume</button>
          <button class="menu-button back-button" id="btn-pause-menu">Back to Menu</button>
        </div>
      </div>
    `;
    
    const app = document.getElementById('app');
    if (app) {
      app.appendChild(this.container);
    }
    
    // Setup event listeners
    this.setupEventListeners();
    
    // Build map grid
    this.buildMapGrid();
    
    // Initial UI state
    this.updateUI(this.gameState.getState());
  }

  private setupEventListeners(): void {
    // Play button
    const btnPlay = document.getElementById('btn-play');
    if (btnPlay) {
      btnPlay.addEventListener('click', () => {
        btnPlay.blur();
        this.gameState.openMapSelect();
      });
    }
    
    // Back button
    const btnBack = document.getElementById('btn-back');
    if (btnBack) {
      btnBack.addEventListener('click', () => {
        btnBack.blur();
        this.gameState.exitToMenu();
      });
    }
    
    // Start button
    const btnStart = document.getElementById('btn-start');
    if (btnStart) {
      btnStart.addEventListener('click', () => {
        btnStart.blur();
        this.gameState.startGame();
      });
    }
    
    // Editor button
    const btnEditor = document.getElementById('btn-editor');
    if (btnEditor) {
      btnEditor.addEventListener('click', () => {
        btnEditor.blur();
        this.gameState.openEditor();
      });
    }

    // Multiplayer button
    const btnMultiplayer = document.getElementById('btn-multiplayer');
    if (btnMultiplayer) {
      btnMultiplayer.addEventListener('click', () => {
        btnMultiplayer.blur();
        this.gameState.openLobby();
        if (!this.lobbyUI) {
          this.lobbyUI = new LobbyUI(this.gameState);
        }
        this.lobbyUI.show();
      });
    }

    // ESC key handling
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        const currentState = this.gameState.getState();
        if (currentState === GameStates.PLAYING) {
          // Pause the game
          this.gameState.pause();
        } else if (currentState === GameStates.PAUSED) {
          // Resume the game
          this.gameState.resume();
        } else if (currentState === GameStates.MAP_SELECT) {
          this.gameState.exitToMenu();
        } else if (currentState === GameStates.EDITOR) {
          this.gameState.exitToMenu();
        } else if (currentState === GameStates.MULTIPLAYER_PLAYING) {
          // Exit multiplayer to menu
          this.gameState.exitToMenu();
        } else if (currentState === GameStates.LOBBY) {
          // Exit lobby to menu
          this.gameState.exitToMenu();
        }
      }
    });
    
    // Resume button
    const btnResume = document.getElementById('btn-resume');
    if (btnResume) {
      btnResume.addEventListener('click', () => {
        btnResume.blur();
        this.gameState.resume();
      });
    }
    
    // Pause menu back button
    const btnPauseMenu = document.getElementById('btn-pause-menu');
    if (btnPauseMenu) {
      btnPauseMenu.addEventListener('click', () => {
        btnPauseMenu.blur();
        this.gameState.exitToMenu();
      });
    }
    
    // Initialize player count selection
  }
  

  private buildMapGrid(): void {
    const grid = document.getElementById('map-grid');
    if (!grid) return;
    
    const maps = this.gameState.getMaps();
    
    maps.forEach((map, index) => {
      const card = document.createElement('div');
      card.className = 'map-card' + (index === 0 ? ' selected' : '');
      card.dataset.mapId = map.id;
      card.innerHTML = `
        <div class="map-preview"></div>
        <div class="map-name">${map.name}</div>
        <div class="map-description">${map.description}</div>
      `;
      
      card.addEventListener('click', () => {
        // Update selection
        document.querySelectorAll('.map-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.gameState.selectMap(map.id);
      });
      
      grid.appendChild(card);
    });
    
    // Select first map by default
    this.gameState.selectMap(maps[0].id);
  }

  private updateUI(state: GameState): void {
    const mainMenu = document.getElementById('main-menu');
    const mapSelect = document.getElementById('map-select');
    const pauseMenu = document.getElementById('pause-menu');
    const raceFinish = document.getElementById('race-finish');
    const hud = document.getElementById('game-hud');
    const controlsHint = document.getElementById('controls-hint');
    const pauseHint = document.getElementById('pause-hint');
    const buildProgress = document.getElementById('build-progress');
    const powerupIndicators = document.getElementById('powerup-indicators');
    const trackHud = document.getElementById('track-hud');
    const checkpointArrow = document.getElementById('checkpoint-arrow');
    const overlay = document.querySelector('.overlay');
    
    // Hide all
    mainMenu?.classList.add('hidden');
    mapSelect?.classList.add('hidden');
    pauseMenu?.classList.add('hidden');
    raceFinish?.classList.add('hidden');
    hud?.classList.add('hidden');
    controlsHint?.classList.add('hidden');
    pauseHint?.classList.add('hidden');
    buildProgress?.classList.add('hidden');
    powerupIndicators?.classList.add('hidden');
    trackHud?.classList.add('hidden');
    checkpointArrow?.classList.add('hidden');
    
    // Hide title overlay during gameplay (but show during pause)
    if (overlay instanceof HTMLElement) {
      overlay.style.display = (state === GameStates.PLAYING) ? 'none' : 'block';
    }
    
    // Show relevant UI
    switch (state) {
      case GameStates.MENU:
        mainMenu?.classList.remove('hidden');
        break;
      case GameStates.MAP_SELECT:
        mapSelect?.classList.remove('hidden');
        break;
      case GameStates.PLAYING:
        hud?.classList.remove('hidden');
        controlsHint?.classList.remove('hidden');
        pauseHint?.classList.remove('hidden');
        buildProgress?.classList.remove('hidden');
        powerupIndicators?.classList.remove('hidden');
        
        // Show track HUD if in track mode
        const selectedMap = this.gameState.getSelectedMap();
        if (selectedMap?.type === 'track') {
          trackHud?.classList.remove('hidden');
          checkpointArrow?.classList.remove('hidden');
        }
        break;
      case GameStates.PAUSED:
        pauseMenu?.classList.remove('hidden');
        // Keep HUD visible but dimmed
        hud?.classList.remove('hidden');
        buildProgress?.classList.remove('hidden');
        powerupIndicators?.classList.remove('hidden');
        
        // Show track HUD if in track mode
        const pausedMap = this.gameState.getSelectedMap();
        if (pausedMap?.type === 'track') {
          trackHud?.classList.remove('hidden');
        }
        break;
      case GameStates.EDITOR:
        // Editor UI is handled separately
        break;
      case GameStates.RACE_FINISHED:
        raceFinish?.classList.remove('hidden');
        this.showRaceResults();
        break;
      case GameStates.LOBBY:
        // Lobby UI handles itself
        break;
      case GameStates.MULTIPLAYER_COUNTDOWN:
        // Countdown shown by lobby UI
        break;
      case GameStates.MULTIPLAYER_PLAYING:
        // Hide overlay during multiplayer gameplay
        if (overlay instanceof HTMLElement) {
          overlay.style.display = 'none';
        }
        hud?.classList.remove('hidden');
        controlsHint?.classList.remove('hidden');
        pauseHint?.classList.remove('hidden');
        buildProgress?.classList.remove('hidden');
        powerupIndicators?.classList.remove('hidden');

        // Show track HUD if in track mode
        const mpMap = this.gameState.getSelectedMap();
        if (mpMap?.type === 'track') {
          trackHud?.classList.remove('hidden');
          checkpointArrow?.classList.remove('hidden');
        }
        break;
    }
  }
  
  private showRaceResults(): void {
    const results = this.gameState.getRaceResults();
    
    const totalTimeEl = document.getElementById('finish-total-time');
    if (totalTimeEl) {
      totalTimeEl.textContent = results.totalTime.toFixed(1) + 's';
    }
    
    const bestLapEl = document.getElementById('finish-best-lap');
    if (bestLapEl) {
      if (results.bestLap) {
        bestLapEl.textContent = results.bestLap.toFixed(1) + 's';
      } else {
        bestLapEl.textContent = '--';
      }
    }
    
    const lapsEl = document.getElementById('finish-laps');
    if (lapsEl) {
      lapsEl.textContent = results.lapTimes.length.toString();
    }
  }

  updatePlayerNameLabels(players: Array<{ playerId: string; name: string; x: number; y: number; z: number; carColor: Vec3 }>, camera: any): void {
    // Remove old labels
    this.playerNameLabels.forEach((label) => {
      if (label.parentNode) {
        label.parentNode.removeChild(label);
      }
    });
    this.playerNameLabels.clear();

    // Create/update labels for each player
    players.forEach((player) => {
      // Project 3D position to 2D screen coordinates
      // This is a simplified version - in a real implementation, you'd use the camera's view/projection matrices
      const label = document.createElement('div');
      label.className = 'player-name-label';
      label.textContent = player.name;
      label.style.color = `rgb(${player.carColor.map((c) => Math.floor(c * 255)).join(',')})`;
      
      // Position label (simplified - would need proper 3D-to-2D projection)
      // For now, labels will be positioned dynamically by the renderer if needed
      if (!this.container) return;
      this.container.appendChild(label);
      this.playerNameLabels.set(player.playerId, label);
    });
  }

  updateHUD(speed: number, bricksCollected: number = 0, buildProgress: number = 0, activeEffects: ActiveEffect[] = [], trackInfo: TrackInfo | null = null): void {
    const speedEl = document.getElementById('speed-value');
    if (speedEl) {
      speedEl.textContent = Math.abs(Math.round(speed * 10)).toString();
    }
    
    const bricksEl = document.getElementById('bricks-value');
    if (bricksEl) {
      bricksEl.textContent = bricksCollected.toString();
    }
    
    // Update build progress
    const buildCountEl = document.getElementById('build-count');
    const progressFillEl = document.getElementById('progress-fill');
    if (buildCountEl && progressFillEl) {
      buildCountEl.textContent = bricksCollected.toString();
      progressFillEl.style.width = `${buildProgress}%`;
    }
    
    // Update powerup indicators
    const powerupContainer = document.getElementById('powerup-indicators');
    if (powerupContainer) {
      powerupContainer.innerHTML = '';
      
      activeEffects.forEach(effect => {
        const icon = document.createElement('div');
        icon.className = 'powerup-icon';
        
        const name = document.createElement('div');
        name.className = 'powerup-name';
        name.textContent = this.getPowerupName(effect.type);
        name.style.color = this.getPowerupColor(effect.type);
        
        const timer = document.createElement('div');
        timer.className = 'powerup-timer';
        timer.textContent = Math.ceil(effect.timeRemaining) + 's';
        
        icon.appendChild(name);
        icon.appendChild(timer);
        powerupContainer.appendChild(icon);
      });
    }
    
    // Update track HUD
    if (trackInfo) {
      const lapValueEl = document.getElementById('lap-value');
      if (lapValueEl) {
        lapValueEl.textContent = `${trackInfo.currentLap} / ${trackInfo.totalLaps}`;
      }
      
      const lapTimeEl = document.getElementById('lap-time-value');
      if (lapTimeEl && trackInfo.lapStartTime > 0) {
        const currentTime = Date.now();
        const lapTime = (currentTime - trackInfo.lapStartTime) / 1000;
        lapTimeEl.textContent = lapTime.toFixed(1) + 's';
      }
      
      const bestLapEl = document.getElementById('best-lap-value');
      if (bestLapEl) {
        if (trackInfo.bestLapTime) {
          bestLapEl.textContent = trackInfo.bestLapTime.toFixed(1) + 's';
        } else {
          bestLapEl.textContent = '--';
        }
      }
      
      // Update checkpoint indicator
      const checkpointIndicator = document.getElementById('checkpoint-indicator');
      if (checkpointIndicator && trackInfo.totalCheckpoints) {
        checkpointIndicator.innerHTML = '';
        for (let i = 0; i < trackInfo.totalCheckpoints; i++) {
          const dot = document.createElement('div');
          dot.className = 'checkpoint-dot';
          if (i < trackInfo.currentCheckpoint) {
            dot.classList.add('completed');
          } else if (i === trackInfo.currentCheckpoint) {
            dot.classList.add('active');
          }
          checkpointIndicator.appendChild(dot);
        }
      }
    }
    
  }
  
  private getPowerupName(type: string): string {
    const names: Record<string, string> = {
      speed: 'SPEED BOOST',
      nitro: 'NITRO',
      shield: 'SHIELD',
      slowmo: 'SLOW-MO',
      magnet: 'MAGNET',
      jump: 'JUMP',
    };
    return names[type] || type.toUpperCase();
  }
  
  private getPowerupColor(type: string): string {
    const colors: Record<string, string> = {
      speed: '#ff6b35',
      nitro: '#ff1a1a',
      shield: '#4cc9f0',
      slowmo: '#9a33cc',
      magnet: '#00cc4d',
      jump: '#e6e633',
    };
    return colors[type] || '#fff';
  }
  
  updateCheckpointArrow(carPos: Vec3, checkpoint: { x: number; z: number } | null): void {
    const arrowEl = document.getElementById('checkpoint-arrow');
    if (!arrowEl) return;
    
    if (!checkpoint) {
      arrowEl.classList.add('hidden');
      return;
    }
    
    // Calculate direction from car to checkpoint
    const dx = checkpoint.x - carPos[0];
    const dz = checkpoint.z - carPos[2];
    const distance = Math.sqrt(dx * dx + dz * dz);
    
    // Hide arrow if very close
    if (distance < 5) {
      arrowEl.classList.add('hidden');
      return;
    }
    
    arrowEl.classList.remove('hidden');
    
    // Calculate angle (in screen space, accounting for camera view)
    // For top-down-ish view, we need to convert world angle to screen angle
    const angle = Math.atan2(dz, dx);
    // Convert to degrees and adjust for screen coordinates (0° = right, 90° = down)
    const screenAngle = (angle * 180 / Math.PI) + 90;
    
    // Position arrow near edge of screen pointing toward checkpoint
    const screenX = Math.cos(angle) * 200 + window.innerWidth / 2;
    const screenY = Math.sin(angle) * 200 + window.innerHeight / 2;
    
    arrowEl.style.left = `${screenX}px`;
    arrowEl.style.top = `${screenY}px`;
    arrowEl.style.transform = `translate(-50%, -50%) rotate(${screenAngle}deg)`;
  }
}



