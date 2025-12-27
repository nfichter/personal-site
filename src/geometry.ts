// LEGO Supersonic RC Geometry Generator

import type { GeometryData, Vec3, MapConfig, BrickType, PowerupType } from './types';

// LEGO Colors (classic palette)
const COLORS: Record<string, Vec3> = {
  red: [0.8, 0.1, 0.1],
  yellow: [1.0, 0.85, 0.0],
  blue: [0.0, 0.3, 0.7],
  black: [0.12, 0.12, 0.12],
  white: [0.95, 0.95, 0.95],
  gray: [0.5, 0.5, 0.5],
  darkGray: [0.25, 0.25, 0.25],
  orange: [1.0, 0.45, 0.0],
  green: [0.0, 0.5, 0.2],
};

// Baseplate color
const BASEPLATE_COLOR: Vec3 = [0.15, 0.4, 0.15];

class GeometryBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];

  private addVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: Vec3): void {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.colors.push(color[0], color[1], color[2]);
  }

  addQuad(p1: Vec3, p2: Vec3, p3: Vec3, p4: Vec3, normal: Vec3, color: Vec3): void {
    // Triangle 1
    this.addVertex(...p1, ...normal, color);
    this.addVertex(...p2, ...normal, color);
    this.addVertex(...p3, ...normal, color);
    // Triangle 2
    this.addVertex(...p1, ...normal, color);
    this.addVertex(...p3, ...normal, color);
    this.addVertex(...p4, ...normal, color);
  }

  addBox(x: number, y: number, z: number, w: number, h: number, d: number, color: Vec3, addStuds: boolean = false): void {
    const x1 = x - w / 2, x2 = x + w / 2;
    const y1 = y, y2 = y + h;
    const z1 = z - d / 2, z2 = z + d / 2;

    // Front
    this.addQuad([x1, y1, z2], [x2, y1, z2], [x2, y2, z2], [x1, y2, z2], [0, 0, 1], color);
    // Back
    this.addQuad([x2, y1, z1], [x1, y1, z1], [x1, y2, z1], [x2, y2, z1], [0, 0, -1], color);
    // Top
    this.addQuad([x1, y2, z1], [x1, y2, z2], [x2, y2, z2], [x2, y2, z1], [0, 1, 0], color);
    // Bottom
    this.addQuad([x1, y1, z2], [x1, y1, z1], [x2, y1, z1], [x2, y1, z2], [0, -1, 0], color);
    // Right
    this.addQuad([x2, y1, z2], [x2, y1, z1], [x2, y2, z1], [x2, y2, z2], [1, 0, 0], color);
    // Left
    this.addQuad([x1, y1, z1], [x1, y1, z2], [x1, y2, z2], [x1, y2, z1], [-1, 0, 0], color);

    // Add LEGO studs on top
    if (addStuds) {
      const studRadius = 0.12;
      const studHeight = 0.08;
      const studSpacing = 0.4;
      const segments = 8;

      const startX = x - w / 2 + studSpacing / 2;
      const startZ = z - d / 2 + studSpacing / 2;
      const numX = Math.floor(w / studSpacing);
      const numZ = Math.floor(d / studSpacing);

      for (let ix = 0; ix < numX; ix++) {
        for (let iz = 0; iz < numZ; iz++) {
          const sx = startX + ix * studSpacing;
          const sz = startZ + iz * studSpacing;
          this.addCylinder(sx, y2, sz, studRadius, studHeight, segments, color);
        }
      }
    }
  }

  addCylinder(x: number, y: number, z: number, radius: number, height: number, segments: number, color: Vec3): void {
    // Top cap
    for (let i = 0; i < segments; i++) {
      const a1 = (i / segments) * Math.PI * 2;
      const a2 = ((i + 1) / segments) * Math.PI * 2;
      
      const x1 = x + Math.cos(a1) * radius;
      const z1 = z + Math.sin(a1) * radius;
      const x2 = x + Math.cos(a2) * radius;
      const z2 = z + Math.sin(a2) * radius;

      // Top face
      this.addVertex(x, y + height, z, 0, 1, 0, color);
      this.addVertex(x1, y + height, z1, 0, 1, 0, color);
      this.addVertex(x2, y + height, z2, 0, 1, 0, color);

      // Side faces
      const nx1 = Math.cos(a1), nz1 = Math.sin(a1);
      const nx2 = Math.cos(a2), nz2 = Math.sin(a2);

      this.addVertex(x1, y, z1, nx1, 0, nz1, color);
      this.addVertex(x2, y, z2, nx2, 0, nz2, color);
      this.addVertex(x2, y + height, z2, nx2, 0, nz2, color);

      this.addVertex(x1, y, z1, nx1, 0, nz1, color);
      this.addVertex(x2, y + height, z2, nx2, 0, nz2, color);
      this.addVertex(x1, y + height, z1, nx1, 0, nz1, color);
    }
  }

  addWheel(x: number, y: number, z: number, radius: number, width: number, color: Vec3, hubColor: Vec3): void {
    const segments = 16;
    
    // Tire (outer cylinder)
    for (let i = 0; i < segments; i++) {
      const a1 = (i / segments) * Math.PI * 2;
      const a2 = ((i + 1) / segments) * Math.PI * 2;
      
      const y1 = y + Math.cos(a1) * radius;
      const z1 = z + Math.sin(a1) * radius;
      const y2 = y + Math.cos(a2) * radius;
      const z2 = z + Math.sin(a2) * radius;

      const ny1 = Math.cos(a1), nz1 = Math.sin(a1);
      const ny2 = Math.cos(a2), nz2 = Math.sin(a2);

      // Outer surface
      this.addVertex(x - width / 2, y1, z1, 0, ny1, nz1, color);
      this.addVertex(x + width / 2, y1, z1, 0, ny1, nz1, color);
      this.addVertex(x + width / 2, y2, z2, 0, ny2, nz2, color);

      this.addVertex(x - width / 2, y1, z1, 0, ny1, nz1, color);
      this.addVertex(x + width / 2, y2, z2, 0, ny2, nz2, color);
      this.addVertex(x - width / 2, y2, z2, 0, ny2, nz2, color);
    }

    // Hub caps (both sides)
    const hubRadius = radius * 0.6;
    for (let side = -1; side <= 1; side += 2) {
      const xPos = x + (width / 2) * side;
      const nx = side;
      
      for (let i = 0; i < segments; i++) {
        const a1 = (i / segments) * Math.PI * 2;
        const a2 = ((i + 1) / segments) * Math.PI * 2;
        
        const y1 = y + Math.cos(a1) * hubRadius;
        const z1 = z + Math.sin(a1) * hubRadius;
        const y2 = y + Math.cos(a2) * hubRadius;
        const z2 = z + Math.sin(a2) * hubRadius;

        this.addVertex(xPos, y, z, nx, 0, 0, hubColor);
        this.addVertex(xPos, y1, z1, nx, 0, 0, hubColor);
        this.addVertex(xPos, y2, z2, nx, 0, 0, hubColor);
      }
    }
  }

  addWedge(x: number, y: number, z: number, w: number, h: number, d: number, color: Vec3, direction: 'front' | 'back' = 'front'): void {
    const x1 = x - w / 2, x2 = x + w / 2;
    const y1 = y, y2 = y + h;
    const z1 = z - d / 2, z2 = z + d / 2;

    if (direction === 'front') {
      // Sloped front (nose cone effect)
      const slopeNormal: Vec3 = [0, d / Math.sqrt(h * h + d * d), h / Math.sqrt(h * h + d * d)];
      this.addQuad([x1, y1, z2], [x2, y1, z2], [x2, y2, z1], [x1, y2, z1], slopeNormal, color);
      // Bottom
      this.addQuad([x1, y1, z2], [x1, y1, z1], [x2, y1, z1], [x2, y1, z2], [0, -1, 0], color);
      // Back
      this.addQuad([x2, y1, z1], [x1, y1, z1], [x1, y2, z1], [x2, y2, z1], [0, 0, -1], color);
      // Sides
      this.addVertex(x2, y1, z2, 1, 0, 0, color);
      this.addVertex(x2, y1, z1, 1, 0, 0, color);
      this.addVertex(x2, y2, z1, 1, 0, 0, color);
      this.addVertex(x1, y1, z1, -1, 0, 0, color);
      this.addVertex(x1, y1, z2, -1, 0, 0, color);
      this.addVertex(x1, y2, z1, -1, 0, 0, color);
    } else if (direction === 'back') {
      // Sloped back (spoiler mount)
      const slopeNormal: Vec3 = [0, d / Math.sqrt(h * h + d * d), -h / Math.sqrt(h * h + d * d)];
      this.addQuad([x2, y1, z1], [x1, y1, z1], [x1, y2, z2], [x2, y2, z2], slopeNormal, color);
      // Bottom
      this.addQuad([x1, y1, z2], [x1, y1, z1], [x2, y1, z1], [x2, y1, z2], [0, -1, 0], color);
      // Front
      this.addQuad([x1, y1, z2], [x2, y1, z2], [x2, y2, z2], [x1, y2, z2], [0, 0, 1], color);
      // Sides
      this.addVertex(x2, y1, z1, 1, 0, 0, color);
      this.addVertex(x2, y1, z2, 1, 0, 0, color);
      this.addVertex(x2, y2, z2, 1, 0, 0, color);
      this.addVertex(x1, y1, z2, -1, 0, 0, color);
      this.addVertex(x1, y1, z1, -1, 0, 0, color);
      this.addVertex(x1, y2, z2, -1, 0, 0, color);
    }
  }

  getData(): GeometryData {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      vertexCount: this.positions.length / 3
    };
  }
}

export function createLegoSupersonicRC(): GeometryData {
  const builder = new GeometryBuilder();
  
  // === BASE CHASSIS ===
  // Main body base (red)
  builder.addBox(0, 0.2, 0, 2.4, 0.3, 1.2, COLORS.red, true);
  
  // === FRONT SECTION ===
  // Nose wedge
  builder.addWedge(0, 0.5, 1.0, 1.6, 0.25, 0.6, COLORS.red, 'front');
  
  // Front bumper
  builder.addBox(0, 0.15, 1.3, 1.8, 0.15, 0.2, COLORS.black, false);
  
  // Headlights (yellow)
  builder.addBox(-0.6, 0.25, 1.25, 0.25, 0.15, 0.15, COLORS.yellow, false);
  builder.addBox(0.6, 0.25, 1.25, 0.25, 0.15, 0.15, COLORS.yellow, false);
  
  // === COCKPIT ===
  // Cockpit base
  builder.addBox(0, 0.5, -0.1, 1.4, 0.25, 1.0, COLORS.yellow, true);
  
  // Windshield frame (angled)
  builder.addWedge(0, 0.75, 0.3, 1.2, 0.3, 0.4, COLORS.blue, 'front');
  
  // Roll cage bars (black)
  builder.addBox(-0.55, 0.75, -0.2, 0.08, 0.4, 0.08, COLORS.black, false);
  builder.addBox(0.55, 0.75, -0.2, 0.08, 0.4, 0.08, COLORS.black, false);
  builder.addBox(0, 1.15, -0.2, 1.18, 0.08, 0.08, COLORS.black, false);
  
  // === REAR SECTION ===
  // Engine block
  builder.addBox(0, 0.5, -0.7, 1.6, 0.35, 0.6, COLORS.gray, true);
  
  // Exhaust pipes (dark gray cylinders)
  builder.addCylinder(-0.5, 0.5, -1.0, 0.08, 0.3, 8, COLORS.darkGray);
  builder.addCylinder(0.5, 0.5, -1.0, 0.08, 0.3, 8, COLORS.darkGray);
  
  // === SPOILER ===
  // Spoiler mounts
  builder.addBox(-0.5, 0.5, -1.1, 0.1, 0.5, 0.1, COLORS.red, false);
  builder.addBox(0.5, 0.5, -1.1, 0.1, 0.5, 0.1, COLORS.red, false);
  
  // Spoiler wing
  builder.addBox(0, 0.95, -1.1, 1.6, 0.08, 0.35, COLORS.red, true);
  
  // === WHEELS ===
  const wheelY = 0.25;
  const wheelRadius = 0.28;
  const wheelWidth = 0.2;
  
  // Front wheels
  builder.addWheel(-0.95, wheelY, 0.75, wheelRadius, wheelWidth, COLORS.black, COLORS.gray);
  builder.addWheel(0.95, wheelY, 0.75, wheelRadius, wheelWidth, COLORS.black, COLORS.gray);
  
  // Rear wheels (slightly larger)
  builder.addWheel(-0.95, wheelY, -0.7, wheelRadius * 1.1, wheelWidth * 1.2, COLORS.black, COLORS.gray);
  builder.addWheel(0.95, wheelY, -0.7, wheelRadius * 1.1, wheelWidth * 1.2, COLORS.black, COLORS.gray);
  
  // === DECORATIVE DETAILS ===
  // Racing stripes (white)
  builder.addBox(0, 0.51, 0.3, 0.2, 0.01, 1.2, COLORS.white, false);
  builder.addBox(-0.25, 0.51, 0.3, 0.08, 0.01, 1.2, COLORS.white, false);
  builder.addBox(0.25, 0.51, 0.3, 0.08, 0.01, 1.2, COLORS.white, false);
  
  // Number "1" plate
  builder.addBox(0, 0.52, -0.5, 0.35, 0.01, 0.35, COLORS.white, false);
  
  // Side air intakes (black)
  builder.addBox(-1.1, 0.35, 0.1, 0.15, 0.15, 0.4, COLORS.black, false);
  builder.addBox(1.1, 0.35, 0.1, 0.15, 0.15, 0.4, COLORS.black, false);

  return builder.getData();
}

export function createGroundPlane(size: number = 20, color: Vec3 = BASEPLATE_COLOR): GeometryData {
  const builder = new GeometryBuilder();
  
  const y = 0;
  
  // Simple ground quad
  builder.addQuad(
    [-size, y, -size],
    [-size, y, size],
    [size, y, size],
    [size, y, -size],
    [0, 1, 0],
    color
  );
  
  return builder.getData();
}

// Create a larger map with boundary markers
export function createMap(mapConfig: MapConfig): GeometryData {
  const builder = new GeometryBuilder();
  const size = mapConfig.size || 40;
  const color = mapConfig.color || BASEPLATE_COLOR;
  
  // Ground plane
  builder.addQuad(
    [-size, 0, -size],
    [-size, 0, size],
    [size, 0, size],
    [size, 0, -size],
    [0, 1, 0],
    color
  );
  
  // Boundary walls (LEGO brick style)
  const wallHeight = 0.4;
  const wallThickness = 0.8;
  const wallColor: Vec3 = [0.6, 0.1, 0.1]; // Dark red
  
  // North wall
  builder.addBox(0, 0, size - wallThickness / 2, size * 2, wallHeight, wallThickness, wallColor, true);
  // South wall
  builder.addBox(0, 0, -size + wallThickness / 2, size * 2, wallHeight, wallThickness, wallColor, true);
  // East wall
  builder.addBox(size - wallThickness / 2, 0, 0, wallThickness, wallHeight, size * 2, wallColor, true);
  // West wall
  builder.addBox(-size + wallThickness / 2, 0, 0, wallThickness, wallHeight, size * 2, wallColor, true);
  
  // Corner towers (taller LEGO blocks)
  const towerSize = 1.5;
  const towerHeight = 1.2;
  const towerColor: Vec3 = [0.8, 0.8, 0.0]; // Yellow
  
  builder.addBox(size - towerSize / 2, 0, size - towerSize / 2, towerSize, towerHeight, towerSize, towerColor, true);
  builder.addBox(-size + towerSize / 2, 0, size - towerSize / 2, towerSize, towerHeight, towerSize, towerColor, true);
  builder.addBox(size - towerSize / 2, 0, -size + towerSize / 2, towerSize, towerHeight, towerSize, towerColor, true);
  builder.addBox(-size + towerSize / 2, 0, -size + towerSize / 2, towerSize, towerHeight, towerSize, towerColor, true);
  
  // Add some obstacles (LEGO blocks scattered around)
  if (mapConfig.obstacles) {
    mapConfig.obstacles.forEach(obs => {
      builder.addBox(obs.x, 0, obs.z, obs.w, obs.h, obs.d, obs.color, true);
    });
  }
  
  // Track markings (for race tracks)
  if (mapConfig.type === 'track' && mapConfig.checkpoints && mapConfig.checkpoints.length > 0) {
    const startFinish = mapConfig.checkpoints[0]; // First checkpoint is start/finish
    
    // Start/Finish line (checkered pattern)
    const lineWidth = startFinish.width || 8;
    const lineHeight = 0.02;
    const checkeredSize = 1.0;
    const checkeredColor1: Vec3 = [1.0, 1.0, 1.0]; // White
    const checkeredColor2: Vec3 = [0.0, 0.0, 0.0]; // Black
    
    // Create checkered pattern
    const numSquares = Math.floor(lineWidth / checkeredSize);
    for (let i = 0; i < numSquares; i++) {
      const x = startFinish.x - lineWidth / 2 + i * checkeredSize;
      const color = (i + Math.floor(startFinish.z)) % 2 === 0 ? checkeredColor1 : checkeredColor2;
      builder.addBox(x, lineHeight / 2, startFinish.z, checkeredSize, lineHeight, 0.1, color, false);
    }
    
    // Center line (dashed) around track
    if (mapConfig.walls) {
      const outerRadius = mapConfig.walls.outer?.distance || 35;
      const innerRadius = mapConfig.walls.inner?.distance || 12;
      const centerRadius = (outerRadius + innerRadius) / 2;
      const segments = 64;
      const dashLength = 2.0;
      const gapLength = 1.0;
      const lineColor: Vec3 = [1.0, 1.0, 0.0]; // Yellow center line
      
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const dashIndex = Math.floor(i / (segments / (segments / (dashLength + gapLength))));
        const inDash = (dashIndex % 2) === 0;
        
        if (inDash) {
          const angle1 = angle;
          const angle2 = angle + (Math.PI * 2 / segments);
          const x1 = Math.cos(angle1) * centerRadius;
          const z1 = Math.sin(angle1) * centerRadius;
          const x2 = Math.cos(angle2) * centerRadius;
          const z2 = Math.sin(angle2) * centerRadius;
          
          builder.addQuad(
            [x1, lineHeight / 2, z1],
            [x2, lineHeight / 2, z2],
            [x2, lineHeight / 2 + 0.01, z2],
            [x1, lineHeight / 2 + 0.01, z1],
            [0, 1, 0],
            lineColor
          );
        }
      }
    }
  }
  
  // Track walls (circular barriers for race tracks)
  if (mapConfig.walls) {
    const segments = 64; // Number of segments for smooth circle
    
    // Outer circular wall
    if (mapConfig.walls.outer) {
      const outer = mapConfig.walls.outer;
      const radius = outer.distance;
      const wallHeight = outer.height;
      const wallWidth = outer.width;
      const wallColor: Vec3 = [0.6, 0.1, 0.1]; // Dark red LEGO bricks
      
      for (let i = 0; i < segments; i++) {
        const angle1 = (i / segments) * Math.PI * 2;
        const angle2 = ((i + 1) / segments) * Math.PI * 2;
        
        const x1 = Math.cos(angle1) * radius;
        const z1 = Math.sin(angle1) * radius;
        const x2 = Math.cos(angle2) * radius;
        const z2 = Math.sin(angle2) * radius;
        
        // Calculate normal (pointing outward)
        const midAngle = (angle1 + angle2) / 2;
        const normal: Vec3 = [Math.cos(midAngle), 0, Math.sin(midAngle)];
        
        // Create wall segment (vertical wall)
        const y1 = wallHeight / 2;
        const y2 = -wallHeight / 2;
        
        // Front face (outer)
        builder.addQuad(
          [x1, y1, z1],
          [x2, y1, z2],
          [x2, y2, z2],
          [x1, y2, z1],
          normal,
          wallColor
        );
        
        // Back face (inner)
        const innerNormal: Vec3 = [-normal[0], 0, -normal[2]];
        builder.addQuad(
          [x2, y1, z2],
          [x1, y1, z1],
          [x1, y2, z1],
          [x2, y2, z2],
          innerNormal,
          wallColor
        );
        
        // Top face
        builder.addQuad(
          [x1, y1, z1],
          [x2, y1, z2],
          [x2 + normal[0] * wallWidth, y1, z2 + normal[2] * wallWidth],
          [x1 + normal[0] * wallWidth, y1, z1 + normal[2] * wallWidth],
          [0, 1, 0],
          wallColor
        );
        
        // Bottom face
        builder.addQuad(
          [x1, y2, z1],
          [x1 + normal[0] * wallWidth, y2, z1 + normal[2] * wallWidth],
          [x2 + normal[0] * wallWidth, y2, z2 + normal[2] * wallWidth],
          [x2, y2, z2],
          [0, -1, 0],
          wallColor
        );
        
        // Side faces (connect segments)
        if (i < segments - 1) {
          const sideNormal: Vec3 = [
            Math.cos(angle1 + Math.PI / 2),
            0,
            Math.sin(angle1 + Math.PI / 2)
          ];
          builder.addQuad(
            [x1, y1, z1],
            [x1 + normal[0] * wallWidth, y1, z1 + normal[2] * wallWidth],
            [x1 + normal[0] * wallWidth, y2, z1 + normal[2] * wallWidth],
            [x1, y2, z1],
            sideNormal,
            wallColor
          );
        }
      }
    }
    
    // Inner circular wall (pit area barrier)
    if (mapConfig.walls.inner) {
      const inner = mapConfig.walls.inner;
      const radius = inner.distance;
      const wallHeight = inner.height;
      const wallWidth = inner.width;
      const wallColor: Vec3 = [0.4, 0.4, 0.4]; // Gray LEGO bricks
      
      for (let i = 0; i < segments; i++) {
        const angle1 = (i / segments) * Math.PI * 2;
        const angle2 = ((i + 1) / segments) * Math.PI * 2;
        
        const x1 = Math.cos(angle1) * radius;
        const z1 = Math.sin(angle1) * radius;
        const x2 = Math.cos(angle2) * radius;
        const z2 = Math.sin(angle2) * radius;
        
        // Calculate normal (pointing outward from center)
        const midAngle = (angle1 + angle2) / 2;
        const normal: Vec3 = [Math.cos(midAngle), 0, Math.sin(midAngle)];
        
        // Create wall segment (vertical wall)
        const y1 = wallHeight / 2;
        const y2 = -wallHeight / 2;
        
        // Front face (outer)
        builder.addQuad(
          [x1, y1, z1],
          [x2, y1, z2],
          [x2, y2, z2],
          [x1, y2, z1],
          normal,
          wallColor
        );
        
        // Back face (inner)
        const innerNormal: Vec3 = [-normal[0], 0, -normal[2]];
        builder.addQuad(
          [x2, y1, z2],
          [x1, y1, z1],
          [x1, y2, z1],
          [x2, y2, z2],
          innerNormal,
          wallColor
        );
        
        // Top face
        builder.addQuad(
          [x1, y1, z1],
          [x2, y1, z2],
          [x2 + normal[0] * wallWidth, y1, z2 + normal[2] * wallWidth],
          [x1 + normal[0] * wallWidth, y1, z1 + normal[2] * wallWidth],
          [0, 1, 0],
          wallColor
        );
        
        // Bottom face
        builder.addQuad(
          [x1, y2, z1],
          [x1 + normal[0] * wallWidth, y2, z1 + normal[2] * wallWidth],
          [x2 + normal[0] * wallWidth, y2, z2 + normal[2] * wallWidth],
          [x2, y2, z2],
          [0, -1, 0],
          wallColor
        );
      }
    }
  }
  
  // Default decorative blocks for training ground (only if not a track)
  if (mapConfig.type !== 'track') {
    const blockColor: Vec3 = [0.0, 0.4, 0.7]; // Blue
    builder.addBox(10, 0, 10, 2, 0.6, 2, blockColor, true);
    builder.addBox(-12, 0, 8, 3, 0.4, 1.5, blockColor, true);
    builder.addBox(8, 0, -15, 1.5, 0.8, 3, blockColor, true);
    builder.addBox(-8, 0, -10, 2.5, 0.5, 2.5, [0.9, 0.5, 0.0], true); // Orange
    builder.addBox(15, 0, -5, 2, 0.6, 2, [0.0, 0.6, 0.3], true); // Green
    builder.addBox(-15, 0, -18, 3, 0.4, 2, [0.7, 0.0, 0.5], true); // Purple
  }
  
  return builder.getData();
}

// Create a collectible LEGO brick
export function createBrickCollectible(x: number, y: number, z: number, brickType: BrickType): GeometryData {
  const builder = new GeometryBuilder();
  const [w, h, d] = brickType.size;
  const color = brickType.color;
  
  // Main brick body
  builder.addBox(x, y, z, w, h, d, color, false);
  
  // Add studs on top (LEGO characteristic)
  const studRadius = 0.12;
  const studHeight = 0.08;
  const studSpacing = 0.4;
  const segments = 8;
  
  // Calculate stud positions based on brick size
  const numStudsX = Math.max(1, Math.floor(w / studSpacing));
  const numStudsZ = Math.max(1, Math.floor(d / studSpacing));
  
  const startX = x - w / 2 + studSpacing / 2;
  const startZ = z - d / 2 + studSpacing / 2;
  
  for (let ix = 0; ix < numStudsX; ix++) {
    for (let iz = 0; iz < numStudsZ; iz++) {
      const sx = startX + ix * studSpacing;
      const sz = startZ + iz * studSpacing;
      // Only add stud if within brick bounds
      if (sx >= x - w / 2 + studRadius && sx <= x + w / 2 - studRadius &&
          sz >= z - d / 2 + studRadius && sz <= z + d / 2 - studRadius) {
        builder.addCylinder(sx, y + h, sz, studRadius, studHeight, segments, color);
      }
    }
  }
  
  return builder.getData();
}

// Create a ramp (jump surface)
export function createRamp(x: number, z: number, width: number, height: number, angle: number): GeometryData {
  const builder = new GeometryBuilder();
  const length = width * 1.5; // Ramp length
  const color: Vec3 = [0.6, 0.6, 0.6]; // Gray
  
  // Ramp surface (sloped)
  const y1 = 0;
  const y2 = height;
  
  // Calculate corners
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  
  const p1: Vec3 = [x - width/2 * cos, y1, z - width/2 * sin];
  const p2: Vec3 = [x + width/2 * cos, y1, z + width/2 * sin];
  const p3: Vec3 = [x + width/2 * cos + length * sin, y2, z + width/2 * sin - length * cos];
  const p4: Vec3 = [x - width/2 * cos + length * sin, y2, z - width/2 * sin - length * cos];
  
  // Normal for sloped surface
  const normal: Vec3 = [sin, height / Math.sqrt(length * length + height * height), -cos];
  
  builder.addQuad(p1, p2, p3, p4, normal, color);
  
  // Sides
  builder.addQuad(p1, p4, [p4[0], y1, p4[2]], p1, [cos, 0, sin], color);
  builder.addQuad(p2, p3, [p3[0], y1, p3[2]], p2, [-cos, 0, -sin], color);
  
  // Bottom
  builder.addQuad(p1, [p4[0], y1, p4[2]], [p3[0], y1, p3[2]], p2, [0, -1, 0], color);
  
  return builder.getData();
}

// Create a tunnel (drive-through arch)
export function createTunnel(x: number, z: number, length: number, width: number = 3, height: number = 2): GeometryData {
  const builder = new GeometryBuilder();
  const color: Vec3 = [0.4, 0.4, 0.4]; // Dark gray
  
  // Tunnel arch (semicircular)
  const segments = 12;
  const radius = width / 2;
  
  // Arch top
  for (let i = 0; i < segments; i++) {
    const a1 = (i / segments) * Math.PI;
    const a2 = ((i + 1) / segments) * Math.PI;
    
    const y1 = height + Math.sin(a1) * radius;
    const z1 = z - length/2 + Math.cos(a1) * radius;
    const y2 = height + Math.sin(a2) * radius;
    const z2 = z - length/2 + Math.cos(a2) * radius;
    
    // Top face
    builder.addQuad(
      [x - width/2, y1, z1],
      [x + width/2, y1, z1],
      [x + width/2, y2, z2],
      [x - width/2, y2, z2],
      [0, 1, 0],
      color
    );
  }
  
  // Side walls
  builder.addBox(x - width/2, height/2, z, 0.3, height, length, color, false);
  builder.addBox(x + width/2, height/2, z, 0.3, height, length, color, false);
  
  // Top block
  builder.addBox(x, height + radius, z, width, 0.4, length, color, true);
  
  return builder.getData();
}

// Create a checkpoint gate
export function createCheckpoint(x: number, z: number, width: number, height: number = 3): GeometryData {
  const builder = new GeometryBuilder();
  const color: Vec3 = [0.0, 0.8, 0.3]; // Bright green
  const glowColor: Vec3 = [0.2, 1.0, 0.5]; // Brighter green for glow
  
  // Left post
  builder.addBox(x - width/2, height/2, z, 0.3, height, 0.3, color, false);
  
  // Right post
  builder.addBox(x + width/2, height/2, z, 0.3, height, 0.3, color, false);
  
  // Top beam
  builder.addBox(x, height, z, width, 0.2, 0.3, glowColor, false);
  
  // Glow effect (semi-transparent box)
  builder.addBox(x, height/2, z, width * 1.2, height * 0.8, 0.1, glowColor, false);
  
  return builder.getData();
}

// Create a powerup orb
export function createPowerupOrb(x: number, y: number, z: number, type: PowerupType): GeometryData {
  const builder = new GeometryBuilder();
  const color = type.color;
  const radius = 0.3;
  const segments = 16;
  
  // Simple sphere using multiple rings
  for (let ring = 0; ring < 8; ring++) {
    const ringY = y - radius + (ring / 7) * radius * 2;
    const ringRadius = Math.sqrt(radius * radius - (ringY - y) * (ringY - y));
    
    if (ringRadius > 0) {
      for (let i = 0; i < segments; i++) {
        const a1 = (i / segments) * Math.PI * 2;
        const a2 = ((i + 1) / segments) * Math.PI * 2;
        
        const x1 = x + Math.cos(a1) * ringRadius;
        const z1 = z + Math.sin(a1) * ringRadius;
        const x2 = x + Math.cos(a2) * ringRadius;
        const z2 = z + Math.sin(a2) * ringRadius;
        
        if (ring < 7) {
          const nextRingY = y - radius + ((ring + 1) / 7) * radius * 2;
          const nextRingRadius = Math.sqrt(radius * radius - (nextRingY - y) * (nextRingY - y));
          
          if (nextRingRadius > 0) {
            const x3 = x + Math.cos(a2) * nextRingRadius;
            const z3 = z + Math.sin(a2) * nextRingRadius;
            const x4 = x + Math.cos(a1) * nextRingRadius;
            const z4 = z + Math.sin(a1) * nextRingRadius;
            
            const normal: Vec3 = [0, 1, 0];
            builder.addQuad(
              [x1, ringY, z1],
              [x2, ringY, z2],
              [x3, nextRingY, z3],
              [x4, nextRingY, z4],
              normal,
              color
            );
          }
        }
      }
    }
  }
  
  return builder.getData();
}

// Create grid lines for editor
export function createGridLines(size: number, gridSize: number, color: Vec3 = [0.3, 0.3, 0.3]): GeometryData {
  const builder = new GeometryBuilder();
  const halfSize = size / 2;
  
  // Vertical lines (along Z axis)
  for (let x = -halfSize; x <= halfSize; x += gridSize) {
    builder.addQuad(
      [x, 0.01, -halfSize],
      [x, 0.01, halfSize],
      [x + 0.02, 0.01, halfSize],
      [x + 0.02, 0.01, -halfSize],
      [0, 1, 0],
      color
    );
  }
  
  // Horizontal lines (along X axis)
  for (let z = -halfSize; z <= halfSize; z += gridSize) {
    builder.addQuad(
      [-halfSize, 0.01, z],
      [halfSize, 0.01, z],
      [halfSize, 0.01, z + 0.02],
      [-halfSize, 0.01, z + 0.02],
      [0, 1, 0],
      color
    );
  }
  
  return builder.getData();
}

// Create selection outline (wireframe box)
export function createSelectionOutline(x: number, z: number, w: number, h: number, d: number, color: Vec3 = [1.0, 1.0, 0.0]): GeometryData {
  const builder = new GeometryBuilder();
  const x1 = x - w / 2, x2 = x + w / 2;
  const y1 = 0, y2 = h;
  const z1 = z - d / 2, z2 = z + d / 2;
  
  // Thickness of outline
  const t = 0.05;
  
  // Bottom edges
  builder.addBox(x1, y1 + t/2, z1, t, t, t, color, false);
  builder.addBox(x2, y1 + t/2, z1, t, t, t, color, false);
  builder.addBox(x1, y1 + t/2, z2, t, t, t, color, false);
  builder.addBox(x2, y1 + t/2, z2, t, t, t, color, false);
  
  // Top edges
  builder.addBox(x1, y2 - t/2, z1, t, t, t, color, false);
  builder.addBox(x2, y2 - t/2, z1, t, t, t, color, false);
  builder.addBox(x1, y2 - t/2, z2, t, t, t, color, false);
  builder.addBox(x2, y2 - t/2, z2, t, t, t, color, false);
  
  // Vertical edges
  builder.addBox(x1, y1 + h/2, z1, t, h, t, color, false);
  builder.addBox(x2, y1 + h/2, z1, t, h, t, color, false);
  builder.addBox(x1, y1 + h/2, z2, t, h, t, color, false);
  builder.addBox(x2, y1 + h/2, z2, t, h, t, color, false);
  
  return builder.getData();
}

// Create ghost preview (semi-transparent block)
export function createGhostBlock(x: number, z: number, w: number, h: number, d: number, color: Vec3): GeometryData {
  const builder = new GeometryBuilder();
  builder.addBox(x, h / 2, z, w, h, d, color, false);
  return builder.getData();
}

