// Editor Manager - Coordinates editor systems

import { EditorState } from './EditorState';
import { EditorRenderer } from './EditorRenderer';
import { EditorUI } from './EditorUI';
import { MapStorage } from './MapStorage';
import type { GameStateManager } from '../gameState';
import type { Renderer } from '../renderer';
import { PlaceBlockCommand, DeleteBlockCommand, PasteCommand } from './EditorCommands';
import type { BlockPreset, Vec3 } from '../types';
import { createMap } from '../geometry';

export class EditorManager {
  private editorState: EditorState;
  private editorRenderer: EditorRenderer | null = null;
  private editorUI: EditorUI | null = null;
  private editorCamera: { x: number; y: number; z: number; targetX: number; targetZ: number } = {
    x: 0,
    y: 30,
    z: 0,
    targetX: 0,
    targetZ: 0,
  };
  private mouseWorldPos: Vec3 | null = null;
  private isDragging: boolean = false;
  private dragStart: { x: number; z: number } | null = null;

  constructor(
    private gameState: GameStateManager,
    private renderer: Renderer,
    private device: GPUDevice,
    private canvas: HTMLCanvasElement
  ) {
    this.editorState = new EditorState();
    this.setupEventListeners();
  }

  init(): void {
    // Initialize editor renderer
    this.editorRenderer = new EditorRenderer(this.device);
    
    // Initialize editor UI
    this.editorUI = new EditorUI(
      this.editorState,
      this.gameState,
      () => this.saveMap(),
      () => this.testMap()
    );
    
    // Load existing map if editing
    const editingMap = this.gameState.getEditingMap();
    if (editingMap) {
      // Load blocks from map
      const stored = MapStorage.loadMap(editingMap.id);
      if (stored) {
        this.editorState.importBlocks(stored.blocks);
        this.editorState.setMapSize(stored.size);
        this.editorState.setSpawnPoint(stored.spawnPoint);
        this.editorUI?.setMapName(stored.name);
      }
    } else {
      // New map - set defaults
      this.editorState.setMapSize(40);
      this.editorState.setSpawnPoint([0, 0, 0]);
    }
    
    // Update grid
    this.updateGrid();
    
    // Update visuals
    this.updateEditorVisuals();
  }

  private setupEventListeners(): void {
    // Mouse events for placement/selection
    this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    this.canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
    this.canvas.addEventListener('mouseup', () => this.onMouseUp());
    
    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    
    // Camera pan with middle mouse or right mouse
    this.canvas.addEventListener('mousemove', (e) => {
      if (e.buttons === 2 || (e.buttons === 4)) {
        this.panCamera(e.movementX, e.movementY);
      }
    });
    
    // Prevent context menu
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    
    // Wheel for zoom
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomCamera(e.deltaY);
    });
  }

  private onMouseDown(e: MouseEvent): void {
    if (this.gameState.getState() !== 'editor') return;
    
    const tool = this.editorState.getTool();
    const worldPos = this.screenToWorld(e.clientX, e.clientY);
    
    if (!worldPos) return;
    
    if (tool === 'place') {
      const preset = this.editorUI?.getSelectedPreset();
      if (preset) {
        const command = new PlaceBlockCommand(this.editorState, {
          x: worldPos[0],
          z: worldPos[2],
          w: preset.w,
          h: preset.h,
          d: preset.d,
          color: preset.color,
        });
        command.execute();
        this.editorState.pushUndo(() => command.undo());
      }
    } else if (tool === 'select') {
      // Raycast to find clicked block
      const clickedId = this.raycastBlock(worldPos);
      if (clickedId) {
        const multiSelect = e.shiftKey;
        this.editorState.toggleSelection(clickedId);
        if (!multiSelect && !this.editorState.isSelected(clickedId)) {
          this.editorState.clearSelection();
          this.editorState.select(clickedId);
        }
        this.isDragging = true;
        const block = this.editorState.getBlock(clickedId);
        if (block) {
          this.dragStart = { x: block.x - worldPos[0], z: block.z - worldPos[2] };
        }
      } else if (!e.shiftKey) {
        this.editorState.clearSelection();
      }
    } else if (tool === 'delete') {
      const clickedId = this.raycastBlock(worldPos);
      if (clickedId) {
        const command = new DeleteBlockCommand(this.editorState, [clickedId]);
        command.execute();
        this.editorState.pushUndo(() => command.undo());
      }
    }
    
    this.updateEditorVisuals();
  }

  private onMouseMove(e: MouseEvent): void {
    if (this.gameState.getState() !== 'editor') return;
    
    const worldPos = this.screenToWorld(e.clientX, e.clientY);
    this.mouseWorldPos = worldPos;
    
    // Update ghost preview
    if (this.editorState.getTool() === 'place') {
      const preset = this.editorUI?.getSelectedPreset();
      if (preset && worldPos) {
        this.editorRenderer?.updateGhost({
          x: worldPos[0],
          z: worldPos[2],
          w: preset.w,
          h: preset.h,
          d: preset.d,
          color: preset.color,
        });
      }
    } else {
      this.editorRenderer?.updateGhost(null);
    }
    
    // Handle dragging
    if (this.isDragging && worldPos && this.dragStart) {
      const selectedIds = this.editorState.getSelectedIds();
      selectedIds.forEach(id => {
        const block = this.editorState.getBlock(id);
        if (block) {
          this.editorState.updateBlock(id, {
            x: worldPos[0] + this.dragStart!.x,
            z: worldPos[2] + this.dragStart!.z,
          });
        }
      });
      this.updateEditorVisuals();
    }
  }

  private onMouseUp(): void {
    this.isDragging = false;
    this.dragStart = null;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.gameState.getState() !== 'editor') return;
    
    // Undo/Redo
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.editorState.undo();
        this.updateEditorVisuals();
      } else if (e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        this.editorState.redo();
        this.updateEditorVisuals();
      } else if (e.key === 'c') {
        e.preventDefault();
        this.editorState.copy();
      } else if (e.key === 'v') {
        e.preventDefault();
        if (this.mouseWorldPos) {
          const command = new PasteCommand(this.editorState, this.mouseWorldPos);
          command.execute();
          this.editorState.pushUndo(() => command.undo());
          this.updateEditorVisuals();
        }
      }
    }
    
    // Delete key
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const selectedIds = this.editorState.getSelectedIds();
      if (selectedIds.length > 0) {
        const command = new DeleteBlockCommand(this.editorState, selectedIds);
        command.execute();
        this.editorState.pushUndo(() => command.undo());
        this.updateEditorVisuals();
      }
    }
  }

  private screenToWorld(clientX: number, clientY: number): Vec3 | null {
    // Simple top-down projection
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const z = ((clientY - rect.top) / rect.height) * 2 - 1;
    
    // Convert to world coordinates (top-down view)
    const mapSize = this.editorState.getMapSize();
    const worldX = (x * mapSize * 0.5) + this.editorCamera.targetX;
    const worldZ = (z * mapSize * 0.5) + this.editorCamera.targetZ;
    
    return [worldX, 0, worldZ];
  }

  private raycastBlock(worldPos: Vec3): string | null {
    const blocks = this.editorState.getBlocks();
    const threshold = 0.5;
    
    for (const block of blocks) {
      const dx = Math.abs(worldPos[0] - block.x);
      const dz = Math.abs(worldPos[2] - block.z);
      
      if (dx < block.w / 2 + threshold && dz < block.d / 2 + threshold) {
        return block.id;
      }
    }
    
    return null;
  }

  private panCamera(deltaX: number, deltaY: number): void {
    const mapSize = this.editorState.getMapSize();
    const scale = mapSize / 1000;
    this.editorCamera.targetX -= deltaX * scale;
    this.editorCamera.targetZ -= deltaY * scale;
  }

  private zoomCamera(delta: number): void {
    const zoomSpeed = 2;
    this.editorCamera.y = Math.max(10, Math.min(100, this.editorCamera.y + delta * zoomSpeed * 0.01));
  }

  private updateGrid(): void {
    const mapSize = this.editorState.getMapSize();
    const gridSize = this.editorState.getGridSize();
    this.editorRenderer?.updateGrid(mapSize, gridSize);
  }

  private updateEditorVisuals(): void {
    this.editorRenderer?.updateSelections(this.editorState);
    // Trigger render update
    if (this.gameState.getState() === 'editor') {
      // Visuals will be updated on next render frame
    }
  }

  getEditorState(): EditorState {
    return this.editorState;
  }

  getEditorRenderer(): EditorRenderer | null {
    return this.editorRenderer;
  }

  getEditorCamera(): { x: number; y: number; z: number; targetX: number; targetZ: number } {
    return this.editorCamera;
  }

  private saveMap(): void {
    const name = this.editorUI?.getMapName() || 'Untitled Map';
    const blocks = this.editorState.exportBlocks();
    const mapSize = this.editorState.getMapSize();
    const spawnPoint = this.editorState.getSpawnPoint();
    
    const editingMap = this.gameState.getEditingMap();
    const mapId = editingMap?.id || MapStorage.generateMapId(name);
    
    MapStorage.saveMap({
      id: mapId,
      name: name,
      size: mapSize,
      blocks: blocks,
      spawnPoint: spawnPoint,
    });
    
    // Refresh maps list
    this.gameState.refreshMaps();
    
    alert(`Map "${name}" saved successfully!`);
  }

  private testMap(): void {
    // Convert editor blocks to map config
    const blocks = this.editorState.exportBlocks();
    const mapSize = this.editorState.getMapSize();
    const spawnPoint = this.editorState.getSpawnPoint();
    
    const testMap = {
      id: 'test',
      name: 'Test Map',
      description: 'Testing custom map',
      type: 'freeRoam' as const,
      size: mapSize,
      spawnPoint: spawnPoint,
      color: [0.15, 0.4, 0.15] as Vec3,
      obstacles: blocks.map(block => ({
        x: block.x,
        z: block.z,
        w: block.w,
        h: block.h,
        d: block.d,
        color: block.color,
      })),
    };
    
    // Set as selected map and start game
    this.gameState.selectMap('test');
    (this.gameState as any).selectedMap = testMap;
    this.gameState.startGame();
  }

  show(): void {
    this.editorUI?.show();
  }

  hide(): void {
    this.editorUI?.hide();
  }

  cleanup(): void {
    this.editorRenderer?.destroy();
  }
}

