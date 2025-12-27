// WGSL Shaders for LEGO Supersonic RC

export const shaderCode: string = /* wgsl */ `
  struct Uniforms {
    viewProjectionMatrix: mat4x4<f32>,
    modelMatrix: mat4x4<f32>,
    normalMatrix: mat4x4<f32>,
    lightPosition: vec3<f32>,
    cameraPosition: vec3<f32>,
    time: f32,
  }

  @group(0) @binding(0) var<uniform> uniforms: Uniforms;

  struct VertexInput {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec3<f32>,
  }

  struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) worldPosition: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec3<f32>,
  }

  @vertex
  fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    
    let worldPos = uniforms.modelMatrix * vec4<f32>(input.position, 1.0);
    output.worldPosition = worldPos.xyz;
    output.position = uniforms.viewProjectionMatrix * worldPos;
    output.normal = (uniforms.normalMatrix * vec4<f32>(input.normal, 0.0)).xyz;
    output.color = input.color;
    
    return output;
  }

  @fragment
  fn fragmentMain(input: VertexOutput) -> @location(0) vec4<f32> {
    let normal = normalize(input.normal);
    let lightDir = normalize(uniforms.lightPosition - input.worldPosition);
    let viewDir = normalize(uniforms.cameraPosition - input.worldPosition);
    let halfDir = normalize(lightDir + viewDir);
    
    // Ambient
    let ambient = 0.15;
    
    // Diffuse (cel-shaded steps for LEGO look)
    let diff = max(dot(normal, lightDir), 0.0);
    let diffuse = floor(diff * 4.0) / 4.0 * 0.7;
    
    // Specular (plastic shine)
    let spec = pow(max(dot(normal, halfDir), 0.0), 32.0);
    let specular = floor(spec * 3.0) / 3.0 * 0.4;
    
    // Rim lighting for that toy-like edge glow
    let rim = 1.0 - max(dot(viewDir, normal), 0.0);
    let rimLight = pow(rim, 3.0) * 0.15;
    
    let finalColor = input.color * (ambient + diffuse) + vec3<f32>(1.0) * specular + vec3<f32>(0.4, 0.6, 1.0) * rimLight;
    
    return vec4<f32>(finalColor, 1.0);
  }
`;

// Ground/Map shader
export const groundShaderCode: string = /* wgsl */ `
  struct Uniforms {
    viewProjectionMatrix: mat4x4<f32>,
    modelMatrix: mat4x4<f32>,
    normalMatrix: mat4x4<f32>,
    lightPosition: vec3<f32>,
    cameraPosition: vec3<f32>,
    time: f32,
  }

  @group(0) @binding(0) var<uniform> uniforms: Uniforms;

  struct VertexInput {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec3<f32>,
  }

  struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) worldPosition: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec3<f32>,
  }

  @vertex
  fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    
    let worldPos = uniforms.modelMatrix * vec4<f32>(input.position, 1.0);
    output.worldPosition = worldPos.xyz;
    output.position = uniforms.viewProjectionMatrix * worldPos;
    output.normal = input.normal;
    output.color = input.color;
    
    return output;
  }

  @fragment
  fn fragmentMain(input: VertexOutput) -> @location(0) vec4<f32> {
    let normal = normalize(input.normal);
    let lightDir = normalize(uniforms.lightPosition - input.worldPosition);
    let viewDir = normalize(uniforms.cameraPosition - input.worldPosition);
    
    // Check if this is a wall/elevated surface (y > 0.1)
    let isWall = input.worldPosition.y > 0.05;
    
    var color = input.color;
    
    if (!isWall) {
      // LEGO baseplate grid pattern (only on ground)
      let gridSize = 0.8;
      let gridX = fract(input.worldPosition.x / gridSize + 0.5);
      let gridZ = fract(input.worldPosition.z / gridSize + 0.5);
      
      let studRadius = 0.32;
      let distFromCenter = length(vec2<f32>(gridX - 0.5, gridZ - 0.5));
      
      // Stud circles on baseplate
      if (distFromCenter < studRadius) {
        let height = sqrt(studRadius * studRadius - distFromCenter * distFromCenter);
        color = color * (1.0 + height * 0.25);
      }
      
      // Subtle grid lines
      let lineWidth = 0.015;
      if (gridX < lineWidth || gridX > 1.0 - lineWidth || gridZ < lineWidth || gridZ > 1.0 - lineWidth) {
        color = color * 0.88;
      }
    } else {
      // Wall/block lighting
      let diff = max(dot(normal, lightDir), 0.0);
      let diffuse = floor(diff * 4.0) / 4.0 * 0.6;
      let ambient = 0.25;
      
      // Specular for plastic look
      let halfDir = normalize(lightDir + viewDir);
      let spec = pow(max(dot(normal, halfDir), 0.0), 24.0);
      let specular = spec * 0.3;
      
      color = color * (ambient + diffuse) + vec3<f32>(1.0) * specular;
    }
    
    // Ambient lighting for ground
    if (!isWall) {
      let ambient = 0.7;
      let diff = max(dot(normal, lightDir), 0.0) * 0.3;
      color = color * (ambient + diff);
    }
    
    // Distance fog for atmosphere
    let dist = length(uniforms.cameraPosition - input.worldPosition);
    let fogStart = 30.0;
    let fogEnd = 80.0;
    let fogFactor = clamp((dist - fogStart) / (fogEnd - fogStart), 0.0, 0.7);
    let fogColor = vec3<f32>(0.06, 0.08, 0.15);
    color = mix(color, fogColor, fogFactor);
    
    return vec4<f32>(color, 1.0);
  }
`;

