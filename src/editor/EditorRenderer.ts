// Editor Renderer - Grid overlay, selection highlights, ghost preview

import type { EditorState } from './EditorState';
import type { EditorBlock, Vec3 } from '../types';
import { createGridLines, createSelectionOutline, createGhostBlock } from '../geometry';
import type { GeometryData } from '../types';

export class EditorRenderer {
  private gridGeometry: GeometryData | null = null;
  private gridBuffer: GPUBuffer | null = null;
  private gridVertexCount: number = 0;
  
  private selectionGeometries: Map<string, GeometryData> = new Map();
  private selectionBuffers: Map<string, GPUBuffer> = new Map();
  
  private ghostGeometry: GeometryData | null = null;
  private ghostBuffer: GPUBuffer | null = null;
  private ghostVertexCount: number = 0;

  constructor(private device: GPUDevice) {}

  // Update grid geometry
  updateGrid(size: number, gridSize: number): void {
    this.gridGeometry = createGridLines(size, gridSize);
    const vertexData = this.interleaveVertexData(this.gridGeometry);
    
    if (!this.gridBuffer || vertexData.byteLength > this.gridBuffer.size) {
      if (this.gridBuffer) {
        this.gridBuffer.destroy();
      }
      this.gridBuffer = this.device.createBuffer({
        size: vertexData.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
    }
    
    this.device.queue.writeBuffer(
      this.gridBuffer,
      0,
      vertexData.buffer,
      vertexData.byteOffset,
      vertexData.byteLength
    );
    this.gridVertexCount = this.gridGeometry.vertexCount;
  }

  // Update selection outlines
  updateSelections(editorState: EditorState): void {
    const selectedIds = editorState.getSelectedIds();
    
    // Remove old selections
    const currentIds = new Set(selectedIds);
    this.selectionGeometries.forEach((_, id) => {
      if (!currentIds.has(id)) {
        const buffer = this.selectionBuffers.get(id);
        if (buffer) {
          buffer.destroy();
          this.selectionBuffers.delete(id);
        }
        this.selectionGeometries.delete(id);
      }
    });
    
    // Add/update new selections
    selectedIds.forEach(id => {
      const block = editorState.getBlock(id);
      if (block) {
        const geometry = createSelectionOutline(block.x, block.z, block.w, block.h, block.d);
        this.selectionGeometries.set(id, geometry);
        
        const vertexData = this.interleaveVertexData(geometry);
        let buffer = this.selectionBuffers.get(id);
        
        if (!buffer || vertexData.byteLength > buffer.size) {
          if (buffer) {
            buffer.destroy();
          }
          buffer = this.device.createBuffer({
            size: vertexData.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
          });
          this.selectionBuffers.set(id, buffer);
        }
        
        this.device.queue.writeBuffer(
          buffer,
          0,
          vertexData.buffer,
          vertexData.byteOffset,
          vertexData.byteLength
        );
      }
    });
  }

  // Update ghost preview
  updateGhost(block: Omit<EditorBlock, 'id'> | null): void {
    if (!block) {
      this.ghostVertexCount = 0;
      return;
    }
    
    // Create semi-transparent ghost
    const ghostColor: Vec3 = [
      block.color[0] * 0.5,
      block.color[1] * 0.5,
      block.color[2] * 0.5,
    ];
    
    this.ghostGeometry = createGhostBlock(block.x, block.z, block.w, block.h, block.d, ghostColor);
    const vertexData = this.interleaveVertexData(this.ghostGeometry);
    
    if (!this.ghostBuffer || vertexData.byteLength > this.ghostBuffer.size) {
      if (this.ghostBuffer) {
        this.ghostBuffer.destroy();
      }
      this.ghostBuffer = this.device.createBuffer({
        size: vertexData.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
    }
    
    this.device.queue.writeBuffer(
      this.ghostBuffer,
      0,
      vertexData.buffer,
      vertexData.byteOffset,
      vertexData.byteLength
    );
    this.ghostVertexCount = this.ghostGeometry.vertexCount;
  }

  // Get grid buffer
  getGridBuffer(): GPUBuffer | null {
    return this.gridBuffer;
  }

  getGridVertexCount(): number {
    return this.gridVertexCount;
  }

  // Get selection buffers
  getSelectionBuffers(): Map<string, GPUBuffer> {
    return this.selectionBuffers;
  }

  getSelectionGeometries(): Map<string, GeometryData> {
    return this.selectionGeometries;
  }

  // Get ghost buffer
  getGhostBuffer(): GPUBuffer | null {
    return this.ghostBuffer;
  }

  getGhostVertexCount(): number {
    return this.ghostVertexCount;
  }

  // Cleanup
  destroy(): void {
    if (this.gridBuffer) {
      this.gridBuffer.destroy();
    }
    this.selectionBuffers.forEach(buffer => buffer.destroy());
    this.selectionBuffers.clear();
    if (this.ghostBuffer) {
      this.ghostBuffer.destroy();
    }
  }

  // Helper: interleave vertex data
  private interleaveVertexData(geometry: GeometryData): Float32Array {
    const { positions, normals, colors, vertexCount } = geometry;
    const data = new Float32Array(vertexCount * 9);
    
    for (let i = 0; i < vertexCount; i++) {
      const offset = i * 9;
      data[offset + 0] = positions[i * 3 + 0];
      data[offset + 1] = positions[i * 3 + 1];
      data[offset + 2] = positions[i * 3 + 2];
      data[offset + 3] = normals[i * 3 + 0];
      data[offset + 4] = normals[i * 3 + 1];
      data[offset + 5] = normals[i * 3 + 2];
      data[offset + 6] = colors[i * 3 + 0];
      data[offset + 7] = colors[i * 3 + 1];
      data[offset + 8] = colors[i * 3 + 2];
    }
    
    return data;
  }
}

