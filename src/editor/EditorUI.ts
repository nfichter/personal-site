// Editor UI Manager

import type { EditorState } from './EditorState';
import type { BlockPreset, Vec3 } from '../types';
import { MapStorage } from './MapStorage';
import type { GameStateManager } from '../gameState';

export const BLOCK_PRESETS: BlockPreset[] = [
  { name: 'Small Red', w: 1, h: 0.5, d: 1, color: [0.8, 0.1, 0.1] },
  { name: 'Medium Blue', w: 2, h: 0.6, d: 2, color: [0.0, 0.3, 0.7] },
  { name: 'Large Yellow', w: 3, h: 0.8, d: 3, color: [1.0, 0.85, 0.0] },
  { name: 'Wall Green', w: 4, h: 1.0, d: 0.5, color: [0.0, 0.5, 0.2] },
  { name: 'Ramp Gray', w: 2, h: 0.4, d: 2, color: [0.5, 0.5, 0.5] },
  { name: 'Tower Orange', w: 1.5, h: 1.5, d: 1.5, color: [1.0, 0.45, 0.0] },
];

export class EditorUI {
  private container: HTMLDivElement | null = null;
  private selectedPreset: BlockPreset | null = BLOCK_PRESETS[0];
  private mapNameInput: HTMLInputElement | null = null;

  constructor(
    private editorState: EditorState,
    private gameState: GameStateManager,
    private onSave: () => void,
    private onTest: () => void
  ) {
    this.createUI();
    this.setupEventListeners();
  }

  private createUI(): void {
    this.container = document.createElement('div');
    this.container.id = 'editor-ui';
    this.container.innerHTML = `
      <style>
        #editor-ui {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          pointer-events: none;
          font-family: 'Orbitron', sans-serif;
        }
        
        .editor-toolbar {
          position: absolute;
          top: 1rem;
          left: 1rem;
          background: rgba(10, 15, 25, 0.95);
          border: 2px solid #2a3a5a;
          border-radius: 8px;
          padding: 1rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
          min-width: 250px;
          pointer-events: auto;
        }
        
        .tool-group {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        
        .tool-group-label {
          font-size: 0.7rem;
          color: #6688aa;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          margin-bottom: 0.25rem;
        }
        
        .tool-buttons {
          display: flex;
          gap: 0.5rem;
          flex-wrap: wrap;
        }
        
        .tool-button {
          background: rgba(40, 50, 60, 0.8);
          border: 2px solid #2a3a5a;
          color: #fff;
          padding: 0.5rem 1rem;
          font-family: 'Orbitron', sans-serif;
          font-size: 0.8rem;
          cursor: pointer;
          border-radius: 4px;
          transition: all 0.2s ease;
        }
        
        .tool-button:hover {
          border-color: #4cc9f0;
          background: rgba(60, 70, 80, 0.9);
        }
        
        .tool-button.active {
          background: linear-gradient(135deg, #ff6b35 0%, #f7931e 100%);
          border-color: #ff6b35;
        }
        
        .block-palette {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 0.5rem;
        }
        
        .block-preset {
          background: rgba(40, 50, 60, 0.8);
          border: 2px solid #2a3a5a;
          padding: 0.75rem;
          cursor: pointer;
          border-radius: 4px;
          transition: all 0.2s ease;
          text-align: center;
        }
        
        .block-preset:hover {
          border-color: #4cc9f0;
          transform: translateY(-2px);
        }
        
        .block-preset.selected {
          border-color: #ff6b35;
          background: rgba(255, 107, 53, 0.2);
        }
        
        .block-preview {
          width: 100%;
          height: 40px;
          border-radius: 4px;
          margin-bottom: 0.5rem;
          border: 1px solid rgba(255, 255, 255, 0.2);
        }
        
        .block-name {
          font-size: 0.7rem;
          color: #fff;
        }
        
        .editor-input {
          background: rgba(40, 50, 60, 0.8);
          border: 2px solid #2a3a5a;
          color: #fff;
          padding: 0.5rem;
          font-family: 'Orbitron', sans-serif;
          font-size: 0.8rem;
          border-radius: 4px;
          width: 100%;
        }
        
        .editor-input:focus {
          outline: none;
          border-color: #4cc9f0;
        }
        
        .editor-button {
          background: linear-gradient(135deg, #ff6b35 0%, #f7931e 100%);
          border: none;
          color: white;
          padding: 0.75rem 1.5rem;
          font-family: 'Orbitron', sans-serif;
          font-size: 0.9rem;
          font-weight: 700;
          cursor: pointer;
          border-radius: 4px;
          transition: all 0.2s ease;
          width: 100%;
        }
        
        .editor-button:hover {
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(255, 107, 53, 0.4);
        }
        
        .editor-button.secondary {
          background: rgba(60, 70, 90, 0.8);
        }
        
        .editor-button.secondary:hover {
          background: rgba(80, 90, 110, 0.9);
        }
        
        .editor-info {
          position: absolute;
          bottom: 1rem;
          left: 1rem;
          background: rgba(10, 15, 25, 0.95);
          border: 2px solid #2a3a5a;
          border-radius: 8px;
          padding: 1rem;
          pointer-events: auto;
          font-size: 0.75rem;
          color: #6688aa;
        }
        
        .editor-info-item {
          margin-bottom: 0.5rem;
        }
        
        .editor-info-key {
          color: #4cc9f0;
          font-weight: 700;
        }
      </style>
      
      <div class="editor-toolbar">
        <div class="tool-group">
          <div class="tool-group-label">Tools</div>
          <div class="tool-buttons">
            <button class="tool-button active" id="tool-select">Select</button>
            <button class="tool-button" id="tool-place">Place</button>
            <button class="tool-button" id="tool-delete">Delete</button>
          </div>
        </div>
        
        <div class="tool-group">
          <div class="tool-group-label">Block Palette</div>
          <div class="block-palette" id="block-palette"></div>
        </div>
        
        <div class="tool-group">
          <div class="tool-group-label">Map Name</div>
          <input type="text" class="editor-input" id="map-name-input" placeholder="My Custom Map" value="Untitled Map">
        </div>
        
        <div class="tool-group">
          <button class="editor-button" id="btn-save">Save Map</button>
          <button class="editor-button secondary" id="btn-test" style="margin-top: 0.5rem;">Test Map</button>
          <button class="editor-button secondary" id="btn-exit" style="margin-top: 0.5rem;">Exit Editor</button>
        </div>
        
        <div class="tool-group">
          <label style="display: flex; align-items: center; gap: 0.5rem; color: #fff; font-size: 0.8rem; cursor: pointer;">
            <input type="checkbox" id="grid-toggle" checked>
            Snap to Grid
          </label>
        </div>
      </div>
      
      <div class="editor-info">
        <div class="editor-info-item">
          <span class="editor-info-key">Ctrl+Z:</span> Undo
        </div>
        <div class="editor-info-item">
          <span class="editor-info-key">Ctrl+Shift+Z:</span> Redo
        </div>
        <div class="editor-info-item">
          <span class="editor-info-key">Ctrl+C:</span> Copy
        </div>
        <div class="editor-info-item">
          <span class="editor-info-key">Ctrl+V:</span> Paste
        </div>
        <div class="editor-info-item">
          <span class="editor-info-key">Delete:</span> Remove Selected
        </div>
        <div class="editor-info-item">
          <span class="editor-info-key">Click:</span> Place/Select Block
        </div>
      </div>
    `;
    
    const app = document.getElementById('app');
    if (app) {
      app.appendChild(this.container);
    }
    
    this.mapNameInput = document.getElementById('map-name-input') as HTMLInputElement;
    this.buildBlockPalette();
  }

  private buildBlockPalette(): void {
    const palette = document.getElementById('block-palette');
    if (!palette) return;
    
    palette.innerHTML = '';
    
    BLOCK_PRESETS.forEach((preset, index) => {
      const presetEl = document.createElement('div');
      presetEl.className = 'block-preset' + (index === 0 ? ' selected' : '');
      presetEl.dataset.presetIndex = index.toString();
      
      const preview = document.createElement('div');
      preview.className = 'block-preview';
      preview.style.backgroundColor = `rgb(${preset.color[0] * 255}, ${preset.color[1] * 255}, ${preset.color[2] * 255})`;
      
      const name = document.createElement('div');
      name.className = 'block-name';
      name.textContent = preset.name;
      
      presetEl.appendChild(preview);
      presetEl.appendChild(name);
      
      presetEl.addEventListener('click', () => {
        document.querySelectorAll('.block-preset').forEach(el => el.classList.remove('selected'));
        presetEl.classList.add('selected');
        this.selectedPreset = preset;
      });
      
      palette.appendChild(presetEl);
    });
  }

  private setupEventListeners(): void {
    // Tool buttons
    const toolSelect = document.getElementById('tool-select');
    const toolPlace = document.getElementById('tool-place');
    const toolDelete = document.getElementById('tool-delete');
    
    toolSelect?.addEventListener('click', () => {
      this.setTool('select');
      document.querySelectorAll('.tool-button').forEach(btn => btn.classList.remove('active'));
      toolSelect.classList.add('active');
    });
    
    toolPlace?.addEventListener('click', () => {
      this.setTool('place');
      document.querySelectorAll('.tool-button').forEach(btn => btn.classList.remove('active'));
      toolPlace.classList.add('active');
    });
    
    toolDelete?.addEventListener('click', () => {
      this.setTool('delete');
      document.querySelectorAll('.tool-button').forEach(btn => btn.classList.remove('active'));
      toolDelete.classList.add('active');
    });
    
    // Save button
    const btnSave = document.getElementById('btn-save');
    btnSave?.addEventListener('click', () => {
      this.onSave();
    });
    
    // Test button
    const btnTest = document.getElementById('btn-test');
    btnTest?.addEventListener('click', () => {
      this.onTest();
    });
    
    // Exit button
    const btnExit = document.getElementById('btn-exit');
    btnExit?.addEventListener('click', () => {
      this.gameState.exitToMenu();
    });
    
    // Grid toggle
    const gridToggle = document.getElementById('grid-toggle') as HTMLInputElement;
    if (gridToggle) {
      gridToggle.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        this.editorState.setSnapToGrid(checked);
      });
    }
  }

  private setTool(tool: 'select' | 'place' | 'delete'): void {
    this.editorState.setTool(tool);
  }

  getSelectedPreset(): BlockPreset | null {
    return this.selectedPreset;
  }

  getMapName(): string {
    return this.mapNameInput?.value || 'Untitled Map';
  }

  setMapName(name: string): void {
    if (this.mapNameInput) {
      this.mapNameInput.value = name;
    }
  }

  show(): void {
    if (this.container) {
      this.container.style.display = 'block';
    }
  }

  hide(): void {
    if (this.container) {
      this.container.style.display = 'none';
    }
  }
}

