// Map Storage - LocalStorage persistence

import type { StoredMap, EditorBlock, Vec3, MapConfig } from '../types';

const STORAGE_KEY = 'lego_supersonic_custom_maps';

export class MapStorage {
  // Save a map to localStorage
  static saveMap(map: Omit<StoredMap, 'createdAt'>): void {
    const storedMap: StoredMap = {
      ...map,
      createdAt: Date.now(),
    };

    const maps = this.loadAllMaps();
    const index = maps.findIndex(m => m.id === map.id);
    
    if (index >= 0) {
      maps[index] = storedMap;
    } else {
      maps.push(storedMap);
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
    } catch (error) {
      console.error('Failed to save map to localStorage:', error);
      throw new Error('Failed to save map. LocalStorage may be full.');
    }
  }

  // Load all custom maps
  static loadAllMaps(): StoredMap[] {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (!data) return [];
      
      const maps = JSON.parse(data) as StoredMap[];
      return Array.isArray(maps) ? maps : [];
    } catch (error) {
      console.error('Failed to load maps from localStorage:', error);
      return [];
    }
  }

  // Load a specific map by ID
  static loadMap(id: string): StoredMap | null {
    const maps = this.loadAllMaps();
    return maps.find(m => m.id === id) || null;
  }

  // Delete a map
  static deleteMap(id: string): boolean {
    const maps = this.loadAllMaps();
    const index = maps.findIndex(m => m.id === id);
    
    if (index >= 0) {
      maps.splice(index, 1);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
        return true;
      } catch (error) {
        console.error('Failed to delete map from localStorage:', error);
        return false;
      }
    }
    
    return false;
  }

  // Convert StoredMap to MapConfig for game use
  static storedMapToMapConfig(stored: StoredMap): MapConfig {
    return {
      id: stored.id,
      name: stored.name,
      description: `Custom map created ${new Date(stored.createdAt).toLocaleDateString()}`,
      type: 'freeRoam',
      size: stored.size,
      spawnPoint: stored.spawnPoint,
      color: [0.15, 0.4, 0.15], // Default green baseplate
      obstacles: stored.blocks.map(block => ({
        x: block.x,
        z: block.z,
        w: block.w,
        h: block.h,
        d: block.d,
        color: block.color,
      })),
    };
  }

  // Convert MapConfig to StoredMap format
  static mapConfigToStoredMap(config: MapConfig, blocks: EditorBlock[]): Omit<StoredMap, 'createdAt'> {
    return {
      id: config.id,
      name: config.name,
      size: config.size,
      blocks: blocks,
      spawnPoint: config.spawnPoint,
    };
  }

  // Generate a unique ID for a new map
  static generateMapId(name: string): string {
    const baseId = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const maps = this.loadAllMaps();
    let id = baseId;
    let counter = 1;
    
    while (maps.some(m => m.id === id)) {
      id = `${baseId}-${counter}`;
      counter++;
    }
    
    return id;
  }

  // Get storage usage info
  static getStorageInfo(): { used: number; available: number } {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      const used = data ? new Blob([data]).size : 0;
      // Estimate available (most browsers allow ~5-10MB)
      const available = 5 * 1024 * 1024; // 5MB estimate
      return { used, available };
    } catch {
      return { used: 0, available: 0 };
    }
  }
}

