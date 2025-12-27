// Editor Commands for Undo/Redo

import type { EditorBlock, Vec3 } from '../types';
import type { EditorState } from './EditorState';

export interface EditorCommand {
  execute(): void;
  undo(): void;
}

export class PlaceBlockCommand implements EditorCommand {
  private blockId: string;
  private block: Omit<EditorBlock, 'id'>;

  constructor(
    private editorState: EditorState,
    block: Omit<EditorBlock, 'id'>
  ) {
    this.block = { ...block };
    this.blockId = '';
  }

  execute(): void {
    this.blockId = this.editorState.addBlock(this.block);
    this.editorState.clearSelection();
    this.editorState.select(this.blockId);
  }

  undo(): void {
    this.editorState.removeBlock(this.blockId);
    this.editorState.deselect(this.blockId);
  }
}

export class DeleteBlockCommand implements EditorCommand {
  private blocks: EditorBlock[] = [];

  constructor(
    private editorState: EditorState,
    private blockIds: string[]
  ) {
    // Store blocks before deletion
    blockIds.forEach(id => {
      const block = this.editorState.getBlock(id);
      if (block) {
        this.blocks.push({ ...block });
      }
    });
  }

  execute(): void {
    this.blockIds.forEach(id => {
      this.editorState.removeBlock(id);
      this.editorState.deselect(id);
    });
  }

  undo(): void {
    // Restore blocks directly (bypassing grid snapping for undo)
    this.blocks.forEach(block => {
      this.editorState._setBlock(block.id, { ...block });
    });
  }
}

export class MoveBlockCommand implements EditorCommand {
  private originalPositions: Map<string, { x: number; z: number }> = new Map();

  constructor(
    private editorState: EditorState,
    private blockIds: string[],
    private deltaX: number,
    private deltaZ: number
  ) {
    // Store original positions
    blockIds.forEach(id => {
      const block = this.editorState.getBlock(id);
      if (block) {
        this.originalPositions.set(id, { x: block.x, z: block.z });
      }
    });
  }

  execute(): void {
    this.blockIds.forEach(id => {
      const block = this.editorState.getBlock(id);
      if (block) {
        this.editorState.updateBlock(id, {
          x: block.x + this.deltaX,
          z: block.z + this.deltaZ,
        });
      }
    });
  }

  undo(): void {
    this.originalPositions.forEach((pos, id) => {
      this.editorState.updateBlock(id, { x: pos.x, z: pos.z });
    });
  }
}

export class PasteCommand implements EditorCommand {
  private pastedIds: string[] = [];

  constructor(
    private editorState: EditorState,
    private pastePosition: Vec3,
    private offsetX: number = 0,
    private offsetZ: number = 0
  ) {}

  execute(): void {
    const clipboard = this.editorState.getClipboard();
    if (clipboard.length === 0) return;

    // Calculate offset from first block's position
    const firstBlock = clipboard[0];
    const baseX = firstBlock.x;
    const baseZ = firstBlock.z;

    this.pastedIds = [];
    clipboard.forEach(block => {
      const newBlock: Omit<EditorBlock, 'id'> = {
        x: this.pastePosition[0] + (block.x - baseX) + this.offsetX,
        z: this.pastePosition[2] + (block.z - baseZ) + this.offsetZ,
        w: block.w,
        h: block.h,
        d: block.d,
        color: block.color,
      };
      const id = this.editorState.addBlock(newBlock);
      this.pastedIds.push(id);
    });

    // Select pasted blocks
    this.editorState.clearSelection();
    this.pastedIds.forEach(id => this.editorState.select(id, true));
  }

  undo(): void {
    this.pastedIds.forEach(id => {
      this.editorState.removeBlock(id);
    });
    this.pastedIds = [];
  }
}

export class BatchCommand implements EditorCommand {
  constructor(private commands: EditorCommand[]) {}

  execute(): void {
    this.commands.forEach(cmd => cmd.execute());
  }

  undo(): void {
    // Undo in reverse order
    for (let i = this.commands.length - 1; i >= 0; i--) {
      this.commands[i].undo();
    }
  }
}

