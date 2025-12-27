// Editor State Management

import type { EditorBlock, EditorTool, Vec3 } from '../types';

export class EditorState {
  // Tool mode
  private tool: EditorTool = 'select';
  
  // Blocks in the map
  private blocks: Map<string, EditorBlock> = new Map();
  
  // Selection
  private selectedIds: Set<string> = new Set();
  
  // Clipboard
  private clipboard: EditorBlock[] = [];
  
  // Undo/redo history
  private undoStack: Array<() => void> = [];
  private redoStack: Array<() => void> = [];
  private maxHistorySize = 50;
  
  // Grid settings
  private gridSize: number = 1.0;
  private snapToGrid: boolean = true;
  
  // Map settings
  private mapSize: number = 40;
  private spawnPoint: Vec3 = [0, 0, 0];
  
  // Next ID counter
  private nextId: number = 1;

  // Getters
  getTool(): EditorTool {
    return this.tool;
  }

  setTool(tool: EditorTool): void {
    this.tool = tool;
    // Clear selection when switching tools
    if (tool !== 'select') {
      this.clearSelection();
    }
  }

  getBlocks(): EditorBlock[] {
    return Array.from(this.blocks.values());
  }

  getBlock(id: string): EditorBlock | undefined {
    return this.blocks.get(id);
  }

  getSelectedIds(): string[] {
    return Array.from(this.selectedIds);
  }

  getSelectedBlocks(): EditorBlock[] {
    return Array.from(this.selectedIds).map(id => this.blocks.get(id)!).filter(Boolean);
  }

  isSelected(id: string): boolean {
    return this.selectedIds.has(id);
  }

  select(id: string, multiSelect: boolean = false): void {
    if (!multiSelect) {
      this.selectedIds.clear();
    }
    if (this.blocks.has(id)) {
      this.selectedIds.add(id);
    }
  }

  deselect(id: string): void {
    this.selectedIds.delete(id);
  }

  clearSelection(): void {
    this.selectedIds.clear();
  }

  toggleSelection(id: string): void {
    if (this.selectedIds.has(id)) {
      this.deselect(id);
    } else {
      this.select(id, true);
    }
  }

  // Block operations
  addBlock(block: Omit<EditorBlock, 'id'>): string {
    const id = `block_${this.nextId++}`;
    const newBlock: EditorBlock = { ...block, id };
    
    // Snap to grid if enabled
    if (this.snapToGrid) {
      newBlock.x = Math.round(newBlock.x / this.gridSize) * this.gridSize;
      newBlock.z = Math.round(newBlock.z / this.gridSize) * this.gridSize;
    }
    
    this.blocks.set(id, newBlock);
    return id;
  }

  removeBlock(id: string): boolean {
    return this.blocks.delete(id);
  }

  updateBlock(id: string, updates: Partial<EditorBlock>): void {
    const block = this.blocks.get(id);
    if (block) {
      const updated = { ...block, ...updates };
      // Snap to grid if enabled
      if (this.snapToGrid && (updates.x !== undefined || updates.z !== undefined)) {
        updated.x = Math.round(updated.x / this.gridSize) * this.gridSize;
        updated.z = Math.round(updated.z / this.gridSize) * this.gridSize;
      }
      this.blocks.set(id, updated);
    }
  }

  // Clipboard operations
  copy(): void {
    const selected = this.getSelectedBlocks();
    if (selected.length > 0) {
      // Deep copy blocks
      this.clipboard = selected.map(block => ({ ...block }));
    }
  }

  getClipboard(): EditorBlock[] {
    return this.clipboard;
  }

  clearClipboard(): void {
    this.clipboard = [];
  }

  // History operations
  pushUndo(command: () => void): void {
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxHistorySize) {
      this.undoStack.shift();
    }
    // Clear redo stack when new action is performed
    this.redoStack = [];
  }

  undo(): boolean {
    if (this.undoStack.length === 0) return false;
    
    const command = this.undoStack.pop()!;
    const redoCommand = this.createSnapshotCommand();
    command();
    this.redoStack.push(redoCommand);
    return true;
  }

  redo(): boolean {
    if (this.redoStack.length === 0) return false;
    
    const command = this.redoStack.pop()!;
    const undoCommand = this.createSnapshotCommand();
    command();
    this.undoStack.push(undoCommand);
    return true;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  // Create a snapshot command for undo/redo
  private createSnapshotCommand(): () => void {
    const snapshot = new Map(this.blocks);
    return () => {
      this.blocks = new Map(snapshot);
    };
  }

  // Grid settings
  getGridSize(): number {
    return this.gridSize;
  }

  setGridSize(size: number): void {
    this.gridSize = Math.max(0.1, size);
  }

  getSnapToGrid(): boolean {
    return this.snapToGrid;
  }

  setSnapToGrid(snap: boolean): void {
    this.snapToGrid = snap;
  }

  // Map settings
  getMapSize(): number {
    return this.mapSize;
  }

  setMapSize(size: number): void {
    this.mapSize = Math.max(10, Math.min(200, size));
  }

  getSpawnPoint(): Vec3 {
    return [...this.spawnPoint] as Vec3;
  }

  setSpawnPoint(point: Vec3): void {
    this.spawnPoint = [...point] as Vec3;
  }

  // Clear all blocks
  clear(): void {
    this.blocks.clear();
    this.selectedIds.clear();
    this.undoStack = [];
    this.redoStack = [];
  }

  // Export current state
  exportBlocks(): EditorBlock[] {
    return Array.from(this.blocks.values());
  }

  // Import blocks
  importBlocks(blocks: EditorBlock[]): void {
    this.clear();
    blocks.forEach(block => {
      this.blocks.set(block.id, { ...block });
    });
    // Update next ID counter
    const maxId = blocks.reduce((max, block) => {
      const match = block.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        return Math.max(max, num);
      }
      return max;
    }, 0);
    this.nextId = maxId + 1;
  }

  // Internal access for commands (needed for undo/redo)
  _setBlock(id: string, block: EditorBlock): void {
    this.blocks.set(id, block);
  }
}

