// Game State Manager

import { CollectibleManager } from './collectibles';
import { PowerupManager, POWERUP_TYPES } from './powerups';
import { maps } from './maps/index';
import { MapStorage } from './editor/MapStorage';
import type { MapConfig, TrackInfo } from './types';

export const GameStates = {
  MENU: 'menu',
  MAP_SELECT: 'map_select',
  PLAYING: 'playing',
  PAUSED: 'paused',
  EDITOR: 'editor',
  RACE_FINISHED: 'race_finished',
  // Multiplayer states
  LOBBY: 'lobby',
  MULTIPLAYER_PLAYING: 'multiplayer_playing',
  MULTIPLAYER_COUNTDOWN: 'multiplayer_countdown',
} as const;

export type GameState = typeof GameStates[keyof typeof GameStates];

type StateChangeCallback = (oldState: GameState, newState: GameState) => void;

export class GameStateManager {
  private currentState: GameState = GameStates.MENU;
  private selectedMap: MapConfig | null = null;
  private listeners: StateChangeCallback[] = [];
  
  // Player count
  private playerCount: number = 1;
  
  // Game systems
  public readonly collectibles: CollectibleManager;
  public readonly powerups: PowerupManager;
  
  // Available maps (imported from maps/index.ts + custom maps)
  public readonly maps: MapConfig[];
  
  // Custom maps from localStorage
  private customMaps: MapConfig[] = [];
  
  // Currently editing map (for editor)
  private editingMap: MapConfig | null = null;
  
  // Track mode state
  private currentLap: number = 0;
  private currentCheckpoint: number = 0;
  private lapStartTime: number = 0;
  private lapTimes: number[] = [];
  private bestLapTime: number | null = null;
  
  // Per-player scores
  private scores: number[] = [0];

  constructor() {
    this.collectibles = new CollectibleManager();
    this.powerups = new PowerupManager();
    this.loadCustomMaps();
    this.maps = [...maps, ...this.customMaps];
  }
  
  // Load custom maps from localStorage
  private loadCustomMaps(): void {
    const storedMaps = MapStorage.loadAllMaps();
    this.customMaps = storedMaps.map(stored => MapStorage.storedMapToMapConfig(stored));
  }
  
  // Refresh maps list (after saving/deleting custom maps)
  refreshMaps(): void {
    this.loadCustomMaps();
    // Rebuild maps array
    (this.maps as any).length = 0;
    this.maps.push(...maps, ...this.customMaps);
  }
  
  // Get custom maps only
  getCustomMaps(): MapConfig[] {
    return this.customMaps;
  }
  
  // Set editing map
  setEditingMap(map: MapConfig | null): void {
    this.editingMap = map;
  }
  
  // Get editing map
  getEditingMap(): MapConfig | null {
    return this.editingMap;
  }
  
  // Open editor
  openEditor(map: MapConfig | null = null): void {
    this.editingMap = map;
    this.setState(GameStates.EDITOR);
  }
  
  setPlayerCount(count: number): void {
    // No-op: player count is always 1
  }
  
  getPlayerCount(): number {
    return 1;
  }

  setState(newState: GameState): void {
    const oldState = this.currentState;
    this.currentState = newState;
    this.notifyListeners(oldState, newState);
  }

  getState(): GameState {
    return this.currentState;
  }

  selectMap(mapId: string): void {
    this.selectedMap = this.maps.find(m => m.id === mapId) || this.maps[0];
  }

  getSelectedMap(): MapConfig | null {
    return this.selectedMap;
  }

  getMaps(): MapConfig[] {
    return this.maps;
  }

  onStateChange(callback: StateChangeCallback): void {
    this.listeners.push(callback);
  }

  private notifyListeners(oldState: GameState, newState: GameState): void {
    this.listeners.forEach(cb => cb(oldState, newState));
  }

  // Start playing with selected map
  startGame(): void {
    if (!this.selectedMap) {
      this.selectedMap = this.maps[0];
    }
    
    // Reset game systems
    this.collectibles.reset();
    this.powerups.reset();
    
    // Reset track state
    this.currentLap = 0;
    this.currentCheckpoint = 0;
    this.lapStartTime = Date.now();
    this.lapTimes = [];
    this.bestLapTime = null;
    
    // Spawn collectibles and powerups for the selected map
    const map = this.selectedMap;
    if (map.brickSpawns) {
      map.brickSpawns.forEach(spawn => {
        this.collectibles.spawnBrick(spawn.x, spawn.z);
      });
    }
    
    if (map.powerupSpawns) {
      map.powerupSpawns.forEach(spawn => {
        const type = spawn.type ? POWERUP_TYPES[spawn.type] : null;
        this.powerups.spawnPowerup(spawn.x, spawn.z, type || null);
      });
    }
    
    this.setState(GameStates.PLAYING);
  }
  
  // Track mode: check checkpoint
  checkCheckpoint(checkpointIndex: number): boolean {
    if (this.selectedMap?.type !== 'track') return false;
    
    if (checkpointIndex === this.currentCheckpoint) {
      this.currentCheckpoint++;
      
      // Completed a lap (passed start/finish)
      if (this.selectedMap.checkpoints && this.currentCheckpoint >= this.selectedMap.checkpoints.length) {
        this.completeLap();
      }
      
      return true;
    }
    
    return false;
  }
  
  // Complete a lap
  private completeLap(): void {
    const currentTime = Date.now();
    const lapTime = this.lapStartTime > 0 ? (currentTime - this.lapStartTime) / 1000 : 0;
    
    this.lapTimes.push(lapTime);
    if (!this.bestLapTime || lapTime < this.bestLapTime) {
      this.bestLapTime = lapTime;
    }
    
    this.currentLap++;
    this.currentCheckpoint = 0;
    this.lapStartTime = currentTime;
    
    // Check if race complete
    if (this.selectedMap && this.selectedMap.laps && this.currentLap >= this.selectedMap.laps) {
      // Race finished - could trigger win screen
      console.log('Race complete!');
    }
  }
  
  // Get track progress info
  getTrackInfo(): TrackInfo | null {
    if (this.selectedMap?.type !== 'track') return null;

    return {
      currentLap: this.currentLap + 1,
      totalLaps: this.selectedMap.laps || 3,
      currentCheckpoint: this.currentCheckpoint,
      totalCheckpoints: this.selectedMap.checkpoints?.length || 0,
      lapTimes: this.lapTimes,
      bestLapTime: this.bestLapTime,
      lapStartTime: this.lapStartTime,
    };
  }

  // Get race results for finish screen
  getRaceResults(): { totalTime: number; bestLap: number | null; lapTimes: number[] } {
    const totalTime = this.lapTimes.reduce((sum, t) => sum + t, 0);
    return {
      totalTime,
      bestLap: this.bestLapTime,
      lapTimes: [...this.lapTimes],
    };
  }

  // Return to menu
  exitToMenu(): void {
    this.setState(GameStates.MENU);
  }

  // Go to map selection
  openMapSelect(): void {
    this.setState(GameStates.MAP_SELECT);
  }

  // Pause the game
  pause(): void {
    if (this.currentState === GameStates.PLAYING) {
      this.setState(GameStates.PAUSED);
    }
  }

  // Resume the game
  resume(): void {
    if (this.currentState === GameStates.PAUSED) {
      this.setState(GameStates.PLAYING);
    }
  }

  // Multiplayer methods
  openLobby(): void {
    this.setState(GameStates.LOBBY);
  }

  startMultiplayerCountdown(): void {
    this.setState(GameStates.MULTIPLAYER_COUNTDOWN);
  }

  startMultiplayerGame(): void {
    if (!this.selectedMap) {
      this.selectedMap = this.maps[0];
    }

    // Reset game systems for multiplayer
    this.collectibles.reset();
    this.powerups.reset();

    // Reset track state
    this.currentLap = 0;
    this.currentCheckpoint = 0;
    this.lapStartTime = Date.now();
    this.lapTimes = [];
    this.bestLapTime = null;

    this.setState(GameStates.MULTIPLAYER_PLAYING);
  }

  // Check if in any multiplayer state
  isMultiplayer(): boolean {
    return (
      this.currentState === GameStates.LOBBY ||
      this.currentState === GameStates.MULTIPLAYER_COUNTDOWN ||
      this.currentState === GameStates.MULTIPLAYER_PLAYING
    );
  }
}

