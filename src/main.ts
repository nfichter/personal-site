// LEGO Supersonic RC - WebGPU Personal Site
// Entry Point

import { Renderer } from './renderer';
import { Car } from './car';
import { GameStateManager, GameStates } from './gameState';
import { UIManager } from './ui';
import { InputManager } from './input';
import { EditorManager } from './editor/EditorManager';
import { networkManager, type GameStateUpdate } from './network';

async function main(): Promise<void> {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement | null;
  const loading = document.getElementById('loading');
  const app = document.getElementById('app');
  
  if (!canvas || !app) {
    console.error('Required DOM elements not found');
    return;
  }
  
  // Hide the static controls hint (we'll use dynamic UI)
  const staticHint = document.querySelector('.controls-hint');
  if (staticHint instanceof HTMLElement) {
    staticHint.style.display = 'none';
  }
  
  try {
    // Initialize game state
    const gameState = new GameStateManager();
    
    // Initialize input manager
    const inputManager = new InputManager();
    
    // Initialize car controller (local player)
    const car1 = new Car();

    // Track remote player cars by playerId
    const remoteCars = new Map<string, Car>();

    // Initialize renderer
    const renderer = new Renderer(canvas);
    await renderer.init();
    
    // Initialize UI
    const ui = new UIManager(gameState);
    
    // Initialize editor manager (will be initialized after renderer is ready)
    let editorManager: EditorManager | null = null;
    
    // Wire everything together
    renderer.setGameState(gameState);
    renderer.setCar(car1);
    renderer.setCars([car1]);
    renderer.setInputManager(inputManager);
    renderer.setUI(ui);
    
    // Initialize editor manager after renderer is ready
    const device = renderer.getDevice();
    if (device) {
      editorManager = new EditorManager(gameState, renderer, device, canvas);
      renderer.setEditorManager(editorManager);
    }
    
    // Update car when game starts
    gameState.onStateChange((oldState, newState) => {
      if (newState === GameStates.PLAYING) {
        // Only reset car in single player - in multiplayer, server sets position
        car1.reset();
      }
      // Note: Camera is handled by renderer's state change handler

      // Clean up remote cars when leaving multiplayer
      if (oldState === GameStates.MULTIPLAYER_PLAYING && newState !== GameStates.MULTIPLAYER_PLAYING) {
        remoteCars.clear();
        renderer.setCars([car1]);
        console.log('[Main] Cleared remote cars on exit from multiplayer');
      }

      if (newState === GameStates.EDITOR) {
        // Initialize editor
        if (editorManager) {
          editorManager.init();
          editorManager.show();
        }
      } else {
        // Hide editor when leaving editor mode
        if (editorManager) {
          editorManager.hide();
        }
      }
    });

    // Listen for multiplayer game state updates from server
    networkManager.on('gameState', (update: GameStateUpdate) => {
      // Only apply in multiplayer mode
      if (gameState.getState() !== GameStates.MULTIPLAYER_PLAYING) return;

      const localPlayerId = networkManager.getPlayerId();

      // Track which remote cars are still active
      const activeRemoteIds = new Set<string>();

      // Debug: log all cars in the update
      console.log('[Main] Game state update - localPlayerId:', localPlayerId, 'cars in update:', update.cars.map(c => c.playerId));

      // Process all car states
      let foundLocalCar = false;
      for (const carState of update.cars) {
        if (carState.playerId === localPlayerId) {
          // Local player car
          foundLocalCar = true;
          console.log('[Main] Syncing local car to pos:', carState.x.toFixed(2), carState.y.toFixed(2), carState.z.toFixed(2));
          car1.syncFromNetwork(carState);
        } else {
          // Remote player car
          activeRemoteIds.add(carState.playerId);

          let remoteCar = remoteCars.get(carState.playerId);
          if (!remoteCar) {
            // Create new remote car
            remoteCar = new Car();
            remoteCars.set(carState.playerId, remoteCar);
            console.log('[Main] Created remote car for player:', carState.playerId);
          }

          // Update remote car state
          remoteCar.syncFromNetwork(carState);
        }
      }

      // Warn if local car wasn't found in update
      if (!foundLocalCar) {
        console.warn('[Main] WARNING: Local player car not found in game state! localPlayerId:', localPlayerId);
      }

      // Remove cars for players who left
      for (const [playerId] of remoteCars) {
        if (!activeRemoteIds.has(playerId)) {
          remoteCars.delete(playerId);
          console.log('[Main] Removed remote car for player:', playerId);
        }
      }

      // Update renderer with all cars (local + remote)
      const allCars = [car1, ...remoteCars.values()];
      renderer.setCars(allCars);
    });
    
    // Hide loading
    if (loading instanceof HTMLElement) {
      loading.style.display = 'none';
    }
    
    // Start render loop
    renderer.start();
    
    console.log('🧱 LEGO Supersonic RC loaded successfully!');
    console.log('🎮 Use WASD or Arrow Keys to drive');
    console.log('🛑 Space to brake, ESC for menu');
    
  } catch (error) {
    console.error('Failed to initialize WebGPU:', error);
    
    // Show error message
    if (loading instanceof HTMLElement) {
      loading.style.display = 'none';
    }
    
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error-message';
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    errorDiv.innerHTML = `
      <h2>WebGPU Not Available</h2>
      <p>${errorMessage}</p>
      <p style="margin-top: 1rem; font-size: 0.9rem; opacity: 0.8;">
        Try using Chrome 113+, Edge 113+, or Safari 18+ (macOS Sonoma).
      </p>
    `;
    app.appendChild(errorDiv);
  }
}

// Wait for DOM
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', main);
} else {
  main();
}

