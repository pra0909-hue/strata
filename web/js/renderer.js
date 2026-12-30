import { T, F } from "./protocol.js?v=292";
import { mat4Perspective, mat4Ortho, mat4LookAt, mat4Mul, mat4Invert, vec4Transform } from "./math.js?v=292";
import { getFocusSex, describeBondKind } from "./describe.js?v=292";
import {
  linkProgram,
  createTerrainGridIndices,
  createArchitecturalMesh,
  createTreeMesh,
  createCitizenMesh,
  createGroundQuadGeometry,
  SKY_VS, SKY_FS,
  TERRAIN_3D_VS, TERRAIN_3D_FS,
  SKIRT_3D_VS, SKIRT_3D_FS,
  WATER_3D_VS, WATER_3D_FS,
  SHADOW_3D_VS, SHADOW_FS,
  SHADOW_DEPTH_STRUCT_VS, SHADOW_DEPTH_TREE_VS, SHADOW_DEPTH_FS,
  STRUCT_3D_VS, STRUCT_3D_FS,
  TREE_3D_VS, TREE_3D_FS,
  AGENT_3D_VS, AGENT_3D_FS,
  PARTICLE_VS, PARTICLE_FS
} from "./shaders.js?v=292";

const DRAMA_ICONS = ['', '💬', '⚠', '🔥', '⚒', '☂', '🌾'];
const DRAMA_COLORS = ['', 'rgba(183,152,255,0.85)', 'rgba(248,113,113,0.9)', 'rgba(251,146,60,0.88)', 'rgba(124,196,181,0.85)', 'rgba(96,165,250,0.9)', 'rgba(251,191,36,0.90)'];

export class StrataRenderer {
  constructor(glCanvas, hudCanvas, gridN, strides) {
    this.glCanvas = glCanvas;
    this.hudCanvas = hudCanvas;
    this.hudCtx = hudCanvas.getContext('2d');
    this.gl = glCanvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl) throw new Error('WebGL2 is required for STRATA v2.9.2 3D rendering.');

    this.gridN = gridN;
    this.cells = gridN * gridN;
    this.structStride = strides.structStride || 16;
    this.agentStride = strides.agentStride || 8;
    this.structCompactStride = strides.structCompactStride || 20;
    this.treeCompactStride = strides.treeCompactStride || 8;
    this.dramaStride = strides.dramaStride || 5;

    this.structCompactCount = 0;
    this.treeCompactCount = 0;
    this.agentCount = 0;
    this.dramaCount = 0;
    this.lastTilesView = null;
    this.lastStructsView = null;
    this.lastStructCompactView = null;
    this.lastDramaView = null;
    this.lastBridgesCollapsed = 0;

    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.dprCap = Math.min(1.5, window.devicePixelRatio || 1);
    this.frameMsBuf = [];
    this.shadowSize = 1024;
    this.shadowsEnabled = true;
    this.shadowSupported = false;
    this.shadowAutoDisabled = false;
    this.lightViewProj = new Float32Array(16);

    this._initPrograms();
    this._initBuffers();
    this._initShadowMap();
    this.resize();
  }

  _initPrograms() {
    const gl = this.gl;
    this.progSky = linkProgram(gl, SKY_VS, SKY_FS);
    this.progTerrain = linkProgram(gl, TERRAIN_3D_VS, TERRAIN_3D_FS);
    this.progSkirt = linkProgram(gl, SKIRT_3D_VS, SKIRT_3D_FS);
    this.progWater = linkProgram(gl, WATER_3D_VS, WATER_3D_FS);
    this.progShadow = linkProgram(gl, SHADOW_3D_VS, SHADOW_FS);
    this.progShadowStruct = linkProgram(gl, SHADOW_DEPTH_STRUCT_VS, SHADOW_DEPTH_FS);
    this.progShadowTree = linkProgram(gl, SHADOW_DEPTH_TREE_VS, SHADOW_DEPTH_FS);
    this.progStruct = linkProgram(gl, STRUCT_3D_VS, STRUCT_3D_FS);
    this.progTree = linkProgram(gl, TREE_3D_VS, TREE_3D_FS);
    this.progAgent = linkProgram(gl, AGENT_3D_VS, AGENT_3D_FS);
    this.progParticle = linkProgram(gl, PARTICLE_VS, PARTICLE_FS);

    this.uSky = {
      uSkyZenith: gl.getUniformLocation(this.progSky, 'uSkyZenith'),
      uSkyHorizon: gl.getUniformLocation(this.progSky, 'uSkyHorizon'),
      uNightMix: gl.getUniformLocation(this.progSky, 'uNightMix'),
      uTime: gl.getUniformLocation(this.progSky, 'uTime'),
      uYaw: gl.getUniformLocation(this.progSky, 'uYaw'),
      uInCat: gl.getUniformLocation(this.progSky, 'uInCat'),
      uCloudMix: gl.getUniformLocation(this.progSky, 'uCloudMix'),
    };
    this.uT = {
      uViewProj: gl.getUniformLocation(this.progTerrain, 'uViewProj'),
      uLightViewProj: gl.getUniformLocation(this.progTerrain, 'uLightViewProj'),
      uCamPos: gl.getUniformLocation(this.progTerrain, 'uCamPos'),
      uN: gl.getUniformLocation(this.progTerrain, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progTerrain, 'uSliceMax'),
      uLens: gl.getUniformLocation(this.progTerrain, 'uLens'),
      uTime: gl.getUniformLocation(this.progTerrain, 'uTime'),
      uSunColor: gl.getUniformLocation(this.progTerrain, 'uSunColor'),
      uSunDir: gl.getUniformLocation(this.progTerrain, 'uSunDir'),
      uFogColor: gl.getUniformLocation(this.progTerrain, 'uFogColor'),
      uShadowMap: gl.getUniformLocation(this.progTerrain, 'uShadowMap'),
      uShadowStrength: gl.getUniformLocation(this.progTerrain, 'uShadowStrength'),
      uNightMix: gl.getUniformLocation(this.progTerrain, 'uNightMix'),
      uFogDensity: gl.getUniformLocation(this.progTerrain, 'uFogDensity'),
      uSnowMix: gl.getUniformLocation(this.progTerrain, 'uSnowMix'),
      uRainMix: gl.getUniformLocation(this.progTerrain, 'uRainMix'),
    };
    this.uSkirt = {
      uViewProj: gl.getUniformLocation(this.progSkirt, 'uViewProj'),
      uCamPos: gl.getUniformLocation(this.progSkirt, 'uCamPos'),
      uFogDensity: gl.getUniformLocation(this.progSkirt, 'uFogDensity'),
      uSunDir: gl.getUniformLocation(this.progSkirt, 'uSunDir'),
      uSunColor: gl.getUniformLocation(this.progSkirt, 'uSunColor'),
      uFogColor: gl.getUniformLocation(this.progSkirt, 'uFogColor'),
      uNightMix: gl.getUniformLocation(this.progSkirt, 'uNightMix'),
      uTime: gl.getUniformLocation(this.progSkirt, 'uTime'),
      uLens: gl.getUniformLocation(this.progSkirt, 'uLens'),
    };
    this.uW = {
      uViewProj: gl.getUniformLocation(this.progWater, 'uViewProj'),
      uLightViewProj: gl.getUniformLocation(this.progWater, 'uLightViewProj'),
      uCamPos: gl.getUniformLocation(this.progWater, 'uCamPos'),
      uN: gl.getUniformLocation(this.progWater, 'uN'),
      uTime: gl.getUniformLocation(this.progWater, 'uTime'),
      uFogDensity: gl.getUniformLocation(this.progWater, 'uFogDensity'),
      uRainMix: gl.getUniformLocation(this.progWater, 'uRainMix'),
      uSunDir: gl.getUniformLocation(this.progWater, 'uSunDir'),
      uSunColor: gl.getUniformLocation(this.progWater, 'uSunColor'),
      uFogColor: gl.getUniformLocation(this.progWater, 'uFogColor'),
      uSkyZenith: gl.getUniformLocation(this.progWater, 'uSkyZenith'),
      uSkyHorizon: gl.getUniformLocation(this.progWater, 'uSkyHorizon'),
      uShadowMap: gl.getUniformLocation(this.progWater, 'uShadowMap'),
      uShadowStrength: gl.getUniformLocation(this.progWater, 'uShadowStrength'),
      uNightMix: gl.getUniformLocation(this.progWater, 'uNightMix'),
      uLens: gl.getUniformLocation(this.progWater, 'uLens'),
      uSliceMax: gl.getUniformLocation(this.progWater, 'uSliceMax'),
    };
    this.uSh = {
      uViewProj: gl.getUniformLocation(this.progShadow, 'uViewProj'),
      uN: gl.getUniformLocation(this.progShadow, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progShadow, 'uSliceMax'),
      uSunDir: gl.getUniformLocation(this.progShadow, 'uSunDir'),
      uShadowAlpha: gl.getUniformLocation(this.progShadow, 'uShadowAlpha'),
    };
    this.uSdS = {
      uLightViewProj: gl.getUniformLocation(this.progShadowStruct, 'uLightViewProj'),
      uN: gl.getUniformLocation(this.progShadowStruct, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progShadowStruct, 'uSliceMax'),
    };
    this.uSdT = {
      uLightViewProj: gl.getUniformLocation(this.progShadowTree, 'uLightViewProj'),
      uN: gl.getUniformLocation(this.progShadowTree, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progShadowTree, 'uSliceMax'),
      uTime: gl.getUniformLocation(this.progShadowTree, 'uTime'),
      uWindStrength: gl.getUniformLocation(this.progShadowTree, 'uWindStrength'),
    };
    this.uS = {
      uViewProj: gl.getUniformLocation(this.progStruct, 'uViewProj'),
      uLightViewProj: gl.getUniformLocation(this.progStruct, 'uLightViewProj'),
      uCamPos: gl.getUniformLocation(this.progStruct, 'uCamPos'),
      uN: gl.getUniformLocation(this.progStruct, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progStruct, 'uSliceMax'),
      uLens: gl.getUniformLocation(this.progStruct, 'uLens'),
      uTime: gl.getUniformLocation(this.progStruct, 'uTime'),
      uSunColor: gl.getUniformLocation(this.progStruct, 'uSunColor'),
      uSunDir: gl.getUniformLocation(this.progStruct, 'uSunDir'),
      uFogColor: gl.getUniformLocation(this.progStruct, 'uFogColor'),
      uShadowMap: gl.getUniformLocation(this.progStruct, 'uShadowMap'),
      uShadowStrength: gl.getUniformLocation(this.progStruct, 'uShadowStrength'),
      uNightMix: gl.getUniformLocation(this.progStruct, 'uNightMix'),
      uFogDensity: gl.getUniformLocation(this.progStruct, 'uFogDensity'),
      uSnowMix: gl.getUniformLocation(this.progStruct, 'uSnowMix'),
      uRainMix: gl.getUniformLocation(this.progStruct, 'uRainMix'),
    };
    this.uTr = {
      uViewProj: gl.getUniformLocation(this.progTree, 'uViewProj'),
      uLightViewProj: gl.getUniformLocation(this.progTree, 'uLightViewProj'),
      uCamPos: gl.getUniformLocation(this.progTree, 'uCamPos'),
      uN: gl.getUniformLocation(this.progTree, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progTree, 'uSliceMax'),
      uLens: gl.getUniformLocation(this.progTree, 'uLens'),
      uTime: gl.getUniformLocation(this.progTree, 'uTime'),
      uSunColor: gl.getUniformLocation(this.progTree, 'uSunColor'),
      uSunDir: gl.getUniformLocation(this.progTree, 'uSunDir'),
      uFogColor: gl.getUniformLocation(this.progTree, 'uFogColor'),
      uShadowMap: gl.getUniformLocation(this.progTree, 'uShadowMap'),
      uShadowStrength: gl.getUniformLocation(this.progTree, 'uShadowStrength'),
      uNightMix: gl.getUniformLocation(this.progTree, 'uNightMix'),
      uFogDensity: gl.getUniformLocation(this.progTree, 'uFogDensity'),
      uWindStrength: gl.getUniformLocation(this.progTree, 'uWindStrength'),
      uSnowMix: gl.getUniformLocation(this.progTree, 'uSnowMix'),
    };
    this.uA = {
      uViewProj: gl.getUniformLocation(this.progAgent, 'uViewProj'),
      uN: gl.getUniformLocation(this.progAgent, 'uN'),
      uSliceMax: gl.getUniformLocation(this.progAgent, 'uSliceMax'),
      uLens: gl.getUniformLocation(this.progAgent, 'uLens'),
      uNightMix: gl.getUniformLocation(this.progAgent, 'uNightMix'),
      uTime: gl.getUniformLocation(this.progAgent, 'uTime'),
      uSunDir: gl.getUniformLocation(this.progAgent, 'uSunDir'),
    };
    this.uP = {
      uViewProj: gl.getUniformLocation(this.progParticle, 'uViewProj'),
      uPointScale: gl.getUniformLocation(this.progParticle, 'uPointScale'),
    };
  }

  _initBuffers() {
    const gl = this.gl;
    this.terrainGeoArray = new Float32Array(this.cells * 6);
    this.bedYScratch = new Float32Array(this.cells);
    this.waterYScratch = new Float32Array(this.cells);
    this.waterYScratch2 = new Float32Array(this.cells);
    this.waterMaskScratch = new Uint8Array(this.cells);
    this.waterIdxArray = new Uint32Array((this.gridN - 1) * (this.gridN - 1) * 6);
    this.waterIdxCount = 0;
    this.maxSkirtVerts = (this.gridN - 1) * 4 * 6 + 6;
    this.skirtArray = new Float32Array(this.maxSkirtVerts * 12);
    this.skirtVertCount = 0;
    this.lastSkirtSliceMax = this.gridN;
    this.terrainGeoReady = false;

    const terrainIndices = createTerrainGridIndices(this.gridN);
    this.terrainIdxCount = terrainIndices.length;
    this.terrainIdxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIdxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, terrainIndices, gl.STATIC_DRAW);

    this.terrainGeoBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainGeoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.terrainGeoArray.byteLength, gl.DYNAMIC_DRAW);

    this.waterIdxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.waterIdxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.waterIdxArray.byteLength, gl.DYNAMIC_DRAW);

    this.skirtBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.skirtArray.byteLength, gl.DYNAMIC_DRAW);

    const archData = createArchitecturalMesh();
    this.archVertCount = archData.length / 8;
    const archBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, archBuf);
    gl.bufferData(gl.ARRAY_BUFFER, archData, gl.STATIC_DRAW);

    const treeData = createTreeMesh();
    this.treeVertCount = treeData.length / 7;
    const treeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, treeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, treeData, gl.STATIC_DRAW);

    const citizenData = createCitizenMesh();
    this.citizenVertCount = citizenData.length / 6;
    const citizenBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, citizenBuf);
    gl.bufferData(gl.ARRAY_BUFFER, citizenData, gl.STATIC_DRAW);

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, createGroundQuadGeometry(), gl.STATIC_DRAW);

    this.tileBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cells * 8 * 4, gl.DYNAMIC_DRAW);

    this.structBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.structBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cells * this.structStride * 4, gl.DYNAMIC_DRAW);

    this.structCompactBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.structCompactBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cells * this.structCompactStride * 4, gl.DYNAMIC_DRAW);

    this.treeCompactBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.treeCompactBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cells * this.treeCompactStride * 4, gl.DYNAMIC_DRAW);

    this.agentBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.agentBuf);
    gl.bufferData(gl.ARRAY_BUFFER, 2048 * this.agentStride * 4, gl.DYNAMIC_DRAW);

    // 360-particle pool (smoke, hearth sparks, embers, whisper motes, rain/snow)
    this.maxParticles = 360;
    this.particlePacked = new Float32Array(this.maxParticles * 8);
    this.particleState = Array.from({ length: this.maxParticles }, () => ({
      life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, px: 0, py: 0, pz: 0, sz: 1, r: 1, g: 1, b: 1, a: 0
    }));
    this.particleCursor = 0;
    this.particleBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particlePacked.byteLength, gl.DYNAMIC_DRAW);

    // VAOs
    this.vaoSky = gl.createVertexArray();

    this.vaoTerrain = gl.createVertexArray();
    gl.bindVertexArray(this.vaoTerrain);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIdxBuf);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainGeoBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.structBuf);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, this.structStride * 4, 32);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, this.structStride * 4, 48);

    this.vaoSkirt = gl.createVertexArray();
    gl.bindVertexArray(this.vaoSkirt);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 48, 40);

    this.vaoWater = gl.createVertexArray();
    gl.bindVertexArray(this.vaoWater);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.waterIdxBuf);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainGeoBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 0);

    const scBytes = this.structCompactStride * 4;
    this.vaoShadow = gl.createVertexArray();
    gl.bindVertexArray(this.vaoShadow);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.structCompactBuf);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, scBytes, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, scBytes, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, scBytes, 48); gl.vertexAttribDivisor(3, 1);

    this.vaoStruct = gl.createVertexArray();
    gl.bindVertexArray(this.vaoStruct);
    gl.bindBuffer(gl.ARRAY_BUFFER, archBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.structCompactBuf);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, scBytes, 0); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, scBytes, 16); gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, scBytes, 32); gl.vertexAttribDivisor(5, 1);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, scBytes, 48); gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, scBytes, 64); gl.vertexAttribDivisor(7, 1);

    const tcBytes = this.treeCompactStride * 4;
    this.vaoTree = gl.createVertexArray();
    gl.bindVertexArray(this.vaoTree);
    gl.bindBuffer(gl.ARRAY_BUFFER, treeBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.treeCompactBuf);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, tcBytes, 0); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, tcBytes, 16); gl.vertexAttribDivisor(4, 1);

    this.vaoAgent = gl.createVertexArray();
    gl.bindVertexArray(this.vaoAgent);
    gl.bindBuffer(gl.ARRAY_BUFFER, citizenBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.agentBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, this.agentStride * 4, 0); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, this.agentStride * 4, 16); gl.vertexAttribDivisor(3, 1);

    this.vaoParticle = gl.createVertexArray();
    gl.bindVertexArray(this.vaoParticle);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  _initShadowMap() {
    const gl = this.gl;
    try {
      this.shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        this.shadowSize,
        this.shadowSize,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.shadowFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      if (gl.drawBuffers) gl.drawBuffers([gl.NONE]);
      if (gl.readBuffer) gl.readBuffer(gl.NONE);

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      this.shadowSupported = status === gl.FRAMEBUFFER_COMPLETE;
      if (this.shadowSupported) {
        gl.clearDepth(1.0);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
    } catch (_) {
      this.shadowSupported = false;
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
      } catch (__) {}
    }
  }

  resize() {
    const dpr = Math.min(this.dprCap, window.devicePixelRatio || 1);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.glCanvas.width = Math.max(1, Math.floor(this.viewW * dpr));
    this.glCanvas.height = Math.max(1, Math.floor(this.viewH * dpr));
    this.hudCanvas.width = Math.max(1, Math.floor(this.viewW * dpr));
    this.hudCanvas.height = Math.max(1, Math.floor(this.viewH * dpr));
    this.hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
  }

  recordFrameCost(rawMs) {
    if (!Number.isFinite(rawMs) || rawMs <= 0) return;
    this.frameMsBuf.push(rawMs);
    if (this.frameMsBuf.length < 20) return;
    const avg = this.frameMsBuf.reduce((a, b) => a + b, 0) / this.frameMsBuf.length;
    this.frameMsBuf.length = 0;
    if (avg > 220 && this.shadowsEnabled) {
      this.shadowsEnabled = false;
      this.shadowAutoDisabled = true;
    }
    let next = this.dprCap;
    if (avg > 280) next = 0.85;
    else if (avg > 140) next = Math.min(this.dprCap, 1.0);
    if (next < this.dprCap - 0.01) {
      this.dprCap = next;
      this.resize();
    }
  }

  uploadFromWasm(wasm, worldPtr) {
    const gl = this.gl;
    const mem = wasm.memory.buffer;
    const tiles = new Float32Array(mem, wasm.world_tile_packed_ptr(worldPtr), wasm.world_tile_packed_len(worldPtr));
    const structs = new Float32Array(mem, wasm.world_struct_packed_ptr(worldPtr), wasm.world_struct_packed_len(worldPtr));
    this.agentCount = wasm.world_agent_count(worldPtr);
    const agents = new Float32Array(mem, wasm.world_agent_packed_ptr(worldPtr), this.agentCount * this.agentStride);

    this.structCompactCount = wasm.world_struct_compact_count(worldPtr);
    const scLen = this.structCompactCount * this.structCompactStride;
    const structCompact = scLen > 0 ? new Float32Array(mem, wasm.world_struct_compact_ptr(worldPtr), scLen) : null;

    this.treeCompactCount = wasm.world_tree_compact_count(worldPtr);
    const tcLen = this.treeCompactCount * this.treeCompactStride;
    const treeCompact = tcLen > 0 ? new Float32Array(mem, wasm.world_tree_compact_ptr(worldPtr), tcLen) : null;

    this.dramaCount = wasm.world_drama_count(worldPtr);
    const dLen = this.dramaCount * this.dramaStride;
    this.lastDramaView = dLen > 0 ? new Float32Array(mem, wasm.world_drama_ptr(worldPtr), dLen).slice() : null;

    this.lastTilesView = tiles;
    this.lastStructsView = structs;
    this.lastStructCompactView = structCompact;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, tiles);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.structBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, structs);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.agentBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, agents);
    if (structCompact && scLen > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.structCompactBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, structCompact);
    }
    if (treeCompact && tcLen > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.treeCompactBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, treeCompact);
    }
    this._rebuildTerrainGeometry(tiles, structs);
  }

  _rebuildTerrainGeometry(tiles, _structs) {
    const gl = this.gl;
    const n = this.gridN;
    const cells = this.cells;
    const bedY = this.bedYScratch;
    const waterY = this.waterYScratch;
    const waterY2 = this.waterYScratch2;
    const waterMask = this.waterMaskScratch;

    // Pass 1: Raw elevation/strata heights and river surface seeds
    for (let i = 0; i < cells; i++) {
      const o = i * 8;
      const elev = tiles[o];
      const water = tiles[o + 1];
      const strata = tiles[o + 5];
      const isRiv = water > 0.68 ? 1 : 0;
      const rawY = elev * 5.2 + (isRiv ? 0.0 : Math.min(1.8, strata * 0.55));
      bedY[i] = rawY;
      waterMask[i] = isRiv;
      waterY[i] = isRiv ? (elev * 5.2 + 0.02) : -999.0;
    }

    // Pass 2: 1 Jacobi smoothing pass over river cells
    for (let z = 0; z < n; z++) {
      const z0 = z > 0 ? z - 1 : 0;
      const z1 = z < n - 1 ? z + 1 : n - 1;
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        if (waterMask[i] === 0) continue;
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x < n - 1 ? x + 1 : n - 1;
        let sum = waterY[i] * 2.0;
        let w = 2.0;
        for (let nz = z0; nz <= z1; nz++) {
          const row = nz * n;
          for (let nx = x0; nx <= x1; nx++) {
            const ni = row + nx;
            if (ni !== i && waterMask[ni] === 1) {
              sum += waterY[ni];
              w += 1.0;
            }
          }
        }
        waterY2[i] = sum / w;
      }
    }
    for (let i = 0; i < cells; i++) {
      if (waterMask[i] === 1) waterY[i] = waterY2[i];
    }

    // Pass 3: Carve riverbed smoothly beneath water level on river cells only
    for (let i = 0; i < cells; i++) {
      if (waterMask[i] === 1) {
        const water = tiles[i * 8 + 1];
        const tDepth = Math.max(0.0, Math.min(1.0, (water - 0.68) / 0.32));
        bedY[i] = Math.min(bedY[i], waterY[i]) - (0.24 + 0.62 * tDepth);
      }
    }

    // Pass 4: 2 rings outward propagation onto dry shore cells (strictly below dry bank bedY)
    for (let ring = 0; ring < 2; ring++) {
      waterY2.set(waterY);
      for (let z = 0; z < n; z++) {
        const z0 = z > 0 ? z - 1 : 0;
        const z1 = z < n - 1 ? z + 1 : n - 1;
        for (let x = 0; x < n; x++) {
          const i = z * n + x;
          if (waterY[i] > -500.0) continue;
          const x0 = x > 0 ? x - 1 : 0;
          const x1 = x < n - 1 ? x + 1 : n - 1;
          let sum = 0.0;
          let cnt = 0;
          for (let nz = z0; nz <= z1; nz++) {
            const row = nz * n;
            for (let nx = x0; nx <= x1; nx++) {
              const wy = waterY[row + nx];
              if (wy > -500.0) {
                sum += wy;
                cnt++;
              }
            }
          }
          if (cnt > 0) {
            waterY2[i] = Math.min(sum / cnt, bedY[i] - 0.06);
          }
        }
      }
      waterY.set(waterY2);
    }
    for (let i = 0; i < cells; i++) {
      if (waterY[i] < -500.0) waterY[i] = bedY[i] - 1.0;
    }

    // Pass 5: Central-difference smooth normals & pack terrainGeoArray
    const geo = this.terrainGeoArray;
    for (let z = 0; z < n; z++) {
      const zm = z > 0 ? z - 1 : 0;
      const zp = z < n - 1 ? z + 1 : n - 1;
      const zSpan = zp - zm || 1;
      for (let x = 0; x < n; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < n - 1 ? x + 1 : n - 1;
        const xSpan = xp - xm || 1;
        const i = z * n + x;
        const dx = (bedY[z * n + xp] - bedY[z * n + xm]) / xSpan;
        const dz = (bedY[zp * n + x] - bedY[zm * n + x]) / zSpan;
        const nx = -dx, ny = 1.0, nz = -dz;
        const inv = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);
        const by = bedY[i];
        const wy = waterY[i];
        const g = i * 6;
        geo[g] = by;
        geo[g + 1] = nx * inv;
        geo[g + 2] = ny * inv;
        geo[g + 3] = nz * inv;
        geo[g + 4] = wy;
        geo[g + 5] = wy - by;
      }
    }

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainGeoBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, geo);

    // Pass 6: Compact water index buffer (quads touching at least one river vertex)
    const wIdx = this.waterIdxArray;
    let wp = 0;
    for (let z = 0; z < n - 1; z++) {
      const row0 = z * n;
      const row1 = row0 + n;
      for (let x = 0; x < n - 1; x++) {
        const i00 = row0 + x;
        const i10 = i00 + 1;
        const i01 = row1 + x;
        const i11 = i01 + 1;
        if ((waterMask[i00] | waterMask[i10] | waterMask[i01] | waterMask[i11]) === 0) continue;
        if (((x + z) & 1) === 0) {
          wIdx[wp++] = i00; wIdx[wp++] = i01; wIdx[wp++] = i11;
          wIdx[wp++] = i00; wIdx[wp++] = i11; wIdx[wp++] = i10;
        } else {
          wIdx[wp++] = i00; wIdx[wp++] = i01; wIdx[wp++] = i10;
          wIdx[wp++] = i10; wIdx[wp++] = i01; wIdx[wp++] = i11;
        }
      }
    }
    this.waterIdxCount = wp;
    if (wp > 0) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.waterIdxBuf);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, wIdx.subarray(0, wp));
    }

    this.terrainGeoReady = true;
    this._updateSkirtBuffer(this.lastSkirtSliceMax);
  }

  _updateSkirtBuffer(sliceMax) {
    const gl = this.gl;
    const n = this.gridN;
    const maxIdx = Math.max(1, Math.min(n - 1, Math.floor(sliceMax) - 1));
    this.lastSkirtSliceMax = sliceMax;
    const tiles = this.lastTilesView;
    if (!tiles || !this.terrainGeoReady) {
      this.skirtVertCount = 0;
      return;
    }
    const bedY = this.bedYScratch;
    const waterY = this.waterYScratch;
    const out = this.skirtArray;
    const halfN = n * 0.5;
    const botY = -5.8;
    let p = 0;

    const pushVert = (x, y, z, nx, ny, nz, vf, strata, water, by, gx, gz) => {
      out[p++] = x; out[p++] = y; out[p++] = z;
      out[p++] = nx; out[p++] = ny; out[p++] = nz;
      out[p++] = vf; out[p++] = strata; out[p++] = water; out[p++] = by;
      out[p++] = gx; out[p++] = gz;
    };

    const pushWallSeg = (g0x, g0z, g1x, g1z, nx, ny, nz) => {
      const i0 = g0z * n + g0x;
      const i1 = g1z * n + g1x;
      const b0 = bedY[i0], b1 = bedY[i1];
      const t0 = Math.max(b0, waterY[i0]), t1 = Math.max(b1, waterY[i1]);
      const s0 = tiles[i0 * 8 + 5], w0 = tiles[i0 * 8 + 1];
      const s1 = tiles[i1 * 8 + 5], w1 = tiles[i1 * 8 + 1];
      const x0 = g0x - halfN, z0 = g0z - halfN;
      const x1 = g1x - halfN, z1 = g1z - halfN;
      pushVert(x0, t0, z0, nx, ny, nz, 1.0, s0, w0, b0, g0x, g0z);
      pushVert(x0, botY, z0, nx, ny, nz, 0.0, s0, w0, b0, g0x, g0z);
      pushVert(x1, botY, z1, nx, ny, nz, 0.0, s1, w1, b1, g1x, g1z);
      pushVert(x0, t0, z0, nx, ny, nz, 1.0, s0, w0, b0, g0x, g0z);
      pushVert(x1, botY, z1, nx, ny, nz, 0.0, s1, w1, b1, g1x, g1z);
      pushVert(x1, t1, z1, nx, ny, nz, 1.0, s1, w1, b1, g1x, g1z);
    };

    // Outward CCW walls matching [0..maxIdx] x [0..maxIdx]
    for (let x = 0; x < maxIdx; x++) pushWallSeg(x, maxIdx, x + 1, maxIdx, 0, 0, 1);       // South (+Z)
    for (let z = maxIdx; z > 0; z--) pushWallSeg(maxIdx, z, maxIdx, z - 1, 1, 0, 0);       // East (+X)
    for (let x = maxIdx; x > 0; x--) pushWallSeg(x, 0, x - 1, 0, 0, 0, -1);                // North (-Z)
    for (let z = 0; z < maxIdx; z++) pushWallSeg(0, z, 0, z + 1, -1, 0, 0);                // West (-X)

    // Bottom bedrock cap (outward normal 0, -1, 0)
    const xMin = -halfN, xMax = maxIdx - halfN, zMin = -halfN, zMax = maxIdx - halfN;
    pushVert(xMin, botY, zMin, 0, -1, 0, 0, 0, 0, botY, 0, 0);
    pushVert(xMax, botY, zMin, 0, -1, 0, 0, 0, 0, botY, maxIdx, 0);
    pushVert(xMax, botY, zMax, 0, -1, 0, 0, 0, 0, botY, maxIdx, maxIdx);
    pushVert(xMin, botY, zMin, 0, -1, 0, 0, 0, 0, botY, 0, 0);
    pushVert(xMax, botY, zMax, 0, -1, 0, 0, 0, 0, botY, maxIdx, maxIdx);
    pushVert(xMin, botY, zMax, 0, -1, 0, 0, 0, 0, botY, 0, maxIdx);

    this.skirtVertCount = p / 12;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, p));
  }

  updateCameraMatrices(cam, focusActive, focusVec) {
    if (focusActive && focusVec && focusVec[0] > 0.5) {
      cam.targetTx = focusVec[5] - this.gridN * 0.5;
      cam.targetTz = focusVec[6] - this.gridN * 0.5;
    }
    if (cam.autoOrbit) cam.targetYaw += 0.0045;
    cam.yaw += (cam.targetYaw - cam.yaw) * 0.14;
    cam.pitch += (cam.targetPitch - cam.pitch) * 0.14;
    cam.dist += (cam.targetDist - cam.dist) * 0.14;
    cam.tx += (cam.targetTx - cam.tx) * 0.14;
    cam.tz += (cam.targetTz - cam.tz) * 0.14;

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const lookY = focusActive ? 2.8 : 2.2;
    cam.eye = [
      cam.tx + cam.dist * cp * sy,
      lookY + cam.dist * sp,
      cam.tz + cam.dist * cp * cy
    ];
    const proj = mat4Perspective(38 * Math.PI / 180, this.viewW / Math.max(1, this.viewH), 0.8, 620.0);
    const view = mat4LookAt(cam.eye, [cam.tx, lookY, cam.tz], [0, 1, 0]);
    cam.viewProj = mat4Mul(proj, view);
    cam.invViewProj = mat4Invert(cam.viewProj);
  }

  projectWorldToScreen(cam, wx, wy, wz) {
    const p = vec4Transform(cam.viewProj, wx, wy, wz, 1.0);
    if (p[3] <= 0.001) return null;
    return [(p[0] / p[3] * 0.5 + 0.5) * this.viewW, (0.5 - p[1] / p[3] * 0.5) * this.viewH];
  }

  screenToGrid3D(cam, sx, sy, sliceMax) {
    if (!cam.invViewProj) return null;
    const nx = (sx / this.viewW) * 2.0 - 1.0;
    const ny = 1.0 - (sy / this.viewH) * 2.0;
    const pNear = vec4Transform(cam.invViewProj, nx, ny, -1.0, 1.0);
    const pFar = vec4Transform(cam.invViewProj, nx, ny, 1.0, 1.0);
    if (Math.abs(pNear[3]) < 1e-6 || Math.abs(pFar[3]) < 1e-6) return null;
    const ro = [pNear[0]/pNear[3], pNear[1]/pNear[3], pNear[2]/pNear[3]];
    const rf = [pFar[0]/pFar[3], pFar[1]/pFar[3], pFar[2]/pFar[3]];
    const rd = [rf[0]-ro[0], rf[1]-ro[1], rf[2]-ro[2]];
    if (Math.abs(rd[1]) < 1e-5) return null;
    const tHit = (2.2 - ro[1]) / rd[1];
    if (tHit < 0) return null;
    const gx = Math.floor(ro[0] + rd[0] * tHit + this.gridN * 0.5 + 0.5);
    const gz = Math.floor(ro[2] + rd[2] * tHit + this.gridN * 0.5 + 0.5);
    if (gx < 0 || gz < 0 || gx >= sliceMax || gz >= sliceMax) return null;
    return { x: gx, y: gz };
  }

  spawnParticle(px, py, pz, vx, vy, vz, maxLife, sz, r, g, b, a) {
    const p = this.particleState[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
    p.px = px; p.py = py; p.pz = pz;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = maxLife; p.maxLife = maxLife;
    p.sz = sz; p.r = r; p.g = g; p.b = b; p.a = a;
  }

  updateParticles(dtSec, cam, t, f, focusActive, nightMix, sliceMax) {
    const inCat = t[T.CAT_ACTIVE] > 0.5;
    const weatherKind = Math.floor(t[T.WEATHER_KIND] || 0);
    const weatherInt = Math.max(0, Math.min(1, t[T.WEATHER_INTENSITY] || 0));

    // High-hit chimney smoke directly from compact active structure buffer
    if (this.lastStructCompactView && this.structCompactCount > 0) {
      const smokeTries = inCat ? 2 : 4;
      for (let k = 0; k < smokeTries; k++) {
        const si = Math.floor(Math.random() * this.structCompactCount) * this.structCompactStride;
        const sc = this.lastStructCompactView;
        const gx = sc[si], gz = sc[si + 1];
        if (gx >= sliceMax || gz >= sliceMax) continue;
        const m = sc[si + 8], topoCode = sc[si + 15];
        if (m > 0.48 && topoCode < 0.5) {
          const elev = sc[si + 2], water = sc[si + 3], strata = sc[si + 4], mass = sc[si + 5], v = sc[si + 6];
          const topY = elev * 5.2 + (water <= 0.68 ? Math.min(1.8, strata * 0.55) : 0);
          const h = (0.85 + Math.pow(v, 1.25) * 4.2) * Math.min(1.5, 0.5 + mass * 0.88);
          this.spawnParticle(
            gx - this.gridN * 0.5 + 0.15, topY + h * 1.28, gz - this.gridN * 0.5 - 0.1,
            0.45 + Math.random() * 0.35 + (weatherKind === 3 ? 1.4 : 0),
            0.9 + Math.random() * 0.45, 0.2,
            2.6 + Math.random(), 6.5, 0.78, 0.78, 0.82, 0.26
          );
        }
      }
    }

    // Courtyard hearth sparks at night
    if (nightMix > 0.35 && this.lastTilesView && this.lastStructsView) {
      for (let k = 0; k < 3; k++) {
        const idx = Math.floor(Math.random() * this.cells);
        const gx = idx % this.gridN, gz = (idx / this.gridN) | 0;
        if (gx >= sliceMax || gz >= sliceMax) continue;
        if (this.lastStructsView[idx * this.structStride + 11] < -0.5) {
          const tOff = idx * 8;
          const topY = this.lastTilesView[tOff] * 5.2 + (this.lastTilesView[tOff + 1] <= 0.68 ? Math.min(1.8, this.lastTilesView[tOff + 5] * 0.55) : 0);
          this.spawnParticle(
            gx - this.gridN * 0.5, topY + 0.2, gz - this.gridN * 0.5,
            (Math.random() - 0.5) * 0.35, 1.3 + Math.random() * 0.9, (Math.random() - 0.5) * 0.35,
            1.4 + Math.random() * 0.8, 5.2, 1.0, 0.68, 0.28, 0.78 * nightMix
          );
        }
      }
    }

    // Rain / Storm / Snow weather particles centered around camera target
    if ((weatherKind === 2 || weatherKind === 3) && weatherInt > 0.1) {
      const drops = weatherKind === 3 ? 12 : 7;
      for (let i = 0; i < drops; i++) {
        const span = Math.min(96, cam.dist * 1.15);
        this.spawnParticle(
          cam.tx + (Math.random() - 0.5) * span,
          16 + Math.random() * 14,
          cam.tz + (Math.random() - 0.5) * span,
          weatherKind === 3 ? -3.4 : -0.6,
          weatherKind === 3 ? -22.0 : -15.5,
          weatherKind === 3 ? 1.8 : 0.3,
          1.35, weatherKind === 3 ? 3.8 : 3.2, 0.72, 0.84, 0.98, 0.42 + weatherInt * 0.24
        );
      }
    } else if (weatherKind === 4 && weatherInt > 0.1) {
      for (let i = 0; i < 6; i++) {
        const span = Math.min(96, cam.dist * 1.15);
        this.spawnParticle(
          cam.tx + (Math.random() - 0.5) * span,
          14 + Math.random() * 12,
          cam.tz + (Math.random() - 0.5) * span,
          (Math.random() - 0.5) * 1.4, -2.6 - Math.random() * 1.2, (Math.random() - 0.5) * 1.4,
          4.5, 4.4, 0.92, 0.95, 1.0, 0.72
        );
      }
    }

    if (inCat) {
      const catKind = Math.floor(t[T.CAT_KIND] || 0);
      const cx = t[T.CAT_CX] - this.gridN * 0.5, cz = t[T.CAT_CY] - this.gridN * 0.5, rad = t[T.CAT_RAD] || 6;
      if (catKind === 5) {
        for (let i = 0; i < 6; i++) {
          const ang = Math.random() * Math.PI * 2, rr = Math.random() * rad * 0.90;
          const isDebris = i >= 4;
          this.spawnParticle(
            cx + Math.cos(ang) * rr, 2.2 + Math.random() * 1.4, cz + Math.sin(ang) * rr,
            (Math.random() - 0.5) * 2.8, 2.2 + Math.random() * 2.8, (Math.random() - 0.5) * 2.8,
            1.3 + Math.random() * 0.9, isDebris ? 6.5 : 8.5,
            isDebris ? 0.42 : 0.74, isDebris ? 0.46 : 0.91, isDebris ? 0.52 : 1.0,
            isDebris ? 0.85 : 0.78
          );
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const ang = Math.random() * Math.PI * 2, rr = Math.random() * rad * 0.85;
          this.spawnParticle(
            cx + Math.cos(ang) * rr, 2.8 + Math.random() * 2.0, cz + Math.sin(ang) * rr,
            (Math.random() - 0.5) * 1.8, 2.6 + Math.random() * 2.6, (Math.random() - 0.5) * 1.8,
            1.6 + Math.random() * 1.2, 9.0, 1.0, 0.42 + Math.random() * 0.25, 0.22, 0.85
          );
        }
      }
    }

    const curCollapsed = Math.floor(t[T.BRIDGES_COLLAPSED] || 0);
    if (curCollapsed > this.lastBridgesCollapsed) {
      this.lastBridgesCollapsed = curCollapsed;
      const bx = inCat ? t[T.CAT_CX] - this.gridN * 0.5 : cam.tx;
      const bz = inCat ? t[T.CAT_CY] - this.gridN * 0.5 : cam.tz;
      for (let i = 0; i < 14; i++) {
        const isStone = (i % 3) === 0;
        this.spawnParticle(
          bx + (Math.random() - 0.5) * 3.0, 2.6 + Math.random() * 1.2, bz + (Math.random() - 0.5) * 3.0,
          (Math.random() - 0.5) * 4.5, 3.0 + Math.random() * 3.8, (Math.random() - 0.5) * 4.5,
          1.4 + Math.random() * 0.9, isStone ? 7.2 : 9.5,
          isStone ? 0.44 : 0.78, isStone ? 0.48 : 0.93, isStone ? 0.54 : 1.0,
          0.90
        );
      }
    } else if (curCollapsed < this.lastBridgesCollapsed) {
      this.lastBridgesCollapsed = curCollapsed;
    }

    if (focusActive && f[F.ACTIVE] > 0.5 && f[F.VORTEX_TTL] > 0.5) {
      this.spawnParticle(
        f[F.FX] - this.gridN * 0.5 + (Math.random() - 0.5) * 0.8, f[F.WORLD_Y] + 0.6, f[F.FY] - this.gridN * 0.5 + (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4,
        1.5, 6.0, 1.0, 0.88, 0.44, 0.85
      );
    }

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particleState[i];
      const o = i * 8;
      if (p.life > 0) {
        p.life -= dtSec;
        p.px += p.vx * dtSec;
        p.py += p.vy * dtSec;
        p.pz += p.vz * dtSec;
        const frac = Math.max(0, p.life / p.maxLife);
        this.particlePacked[o] = p.px;
        this.particlePacked[o+1] = p.py;
        this.particlePacked[o+2] = p.pz;
        this.particlePacked[o+3] = p.sz * (1.15 - 0.30 * frac);
        this.particlePacked[o+4] = p.r;
        this.particlePacked[o+5] = p.g;
        this.particlePacked[o+6] = p.b;
        this.particlePacked[o+7] = p.a * frac;
      } else {
        this.particlePacked[o+7] = 0;
      }
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particlePacked);
  }

  computeAtmosphere(daySec, lightMode, inCat, weatherKind, weatherInt) {
    let phase;
    if (lightMode === 1) phase = 0.48;
    else if (lightMode === 2) phase = 0.25;
    else if (lightMode === 3) phase = 0.78;
    else phase = (((daySec / 86400.0) - 0.25) + 1.0) % 1.0;

    const sunElev = Math.sin(phase * Math.PI * 2);
    const nightMix = Math.max(0, Math.min(1, 0.5 - sunElev * 0.75));
    const duskMix = Math.max(0, 1.0 - Math.abs(sunElev) * 2.4);

    let sunCol = [
      1.0 + duskMix * 0.24 - nightMix * 0.35,
      0.96 - duskMix * 0.14 - nightMix * 0.25,
      0.92 - duskMix * 0.34 + nightMix * 0.12
    ];
    let fogCol = [
      0.10 + duskMix * 0.18 - nightMix * 0.06,
      0.14 + duskMix * 0.07 - nightMix * 0.08,
      0.20 + duskMix * 0.02 - nightMix * 0.06
    ];
    let skyZenith = [
      0.12 + duskMix * 0.08 - nightMix * 0.09,
      0.22 + duskMix * 0.01 - nightMix * 0.16,
      0.38 - duskMix * 0.10 - nightMix * 0.24
    ];
    let skyHorizon = [
      0.24 + duskMix * 0.38 - nightMix * 0.17,
      0.30 + duskMix * 0.12 - nightMix * 0.22,
      0.38 - duskMix * 0.04 - nightMix * 0.22
    ];

    const wI = Math.max(0, Math.min(1, weatherInt || 0));
    let fogDensity = 0.0, cloudMix = 0.0, snowMix = 0.0, rainMix = 0.0, windStrength = 0.2;
    if (weatherKind === 1) {
      fogDensity = 0.65 * wI; cloudMix = 0.45 * wI; windStrength = 0.12;
      fogCol = [fogCol[0] + 0.12 * wI, fogCol[1] + 0.14 * wI, fogCol[2] + 0.15 * wI];
    } else if (weatherKind === 2) {
      fogDensity = 0.34 * wI; cloudMix = 0.72 * wI; rainMix = wI; windStrength = 0.48;
      sunCol = [sunCol[0] * (1 - 0.22 * wI), sunCol[1] * (1 - 0.18 * wI), sunCol[2] * (1 - 0.08 * wI)];
    } else if (weatherKind === 3) {
      fogDensity = 0.52 * wI; cloudMix = 0.95 * wI; rainMix = wI; windStrength = 0.95;
      sunCol = [sunCol[0] * (1 - 0.36 * wI), sunCol[1] * (1 - 0.30 * wI), sunCol[2] * (1 - 0.16 * wI)];
    } else if (weatherKind === 4) {
      fogDensity = 0.40 * wI; cloudMix = 0.62 * wI; snowMix = wI; windStrength = 0.36;
      fogCol = [fogCol[0] + 0.14 * wI, fogCol[1] + 0.16 * wI, fogCol[2] + 0.20 * wI];
    }

    if (inCat) {
      sunCol = [1.15, 0.62, 0.52];
      fogCol = [0.22, 0.08, 0.09];
      skyZenith = [0.16, 0.06, 0.08];
      skyHorizon = [0.42, 0.14, 0.10];
      fogDensity = Math.max(fogDensity, 0.35);
    }

    const sx = Math.cos(phase * Math.PI * 2) * 0.75 + 0.35;
    const sy = Math.max(0.32, Math.abs(sunElev) * 0.85 + 0.32);
    const sz = 0.52;
    const sl = Math.hypot(sx, sy, sz);
    const sunDir = [sx / sl, sy / sl, sz / sl];
    const shadowAlpha = 0.38 * (1.0 - nightMix * 0.55) * (1.0 - cloudMix * 0.45);
    return { sunCol, fogCol, skyZenith, skyHorizon, nightMix, sunDir, shadowAlpha, fogDensity, cloudMix, snowMix, rainMix, windStrength };
  }

  render(state, t, f, nowMs, dtSec) {
    const gl = this.gl;
    const { cam, lens, lightMode, sliceMax, focusActive, selectedTile, showDrama } = state;
    const inCat = t[T.CAT_ACTIVE] > 0.5;
    const weatherKind = Math.floor(t[T.WEATHER_KIND] || 0);
    const weatherInt = t[T.WEATHER_INTENSITY] || 0;
    const atm = this.computeAtmosphere(f[F.DAY_SECONDS] || 34200, lightMode, inCat, weatherKind, weatherInt);
    const tSec = nowMs * 0.001;

    this.updateParticles(Math.min(0.08, dtSec || 0.016), cam, t, f, focusActive, atm.nightMix, sliceMax);

    const useShadows = Boolean(
      this.shadowsEnabled &&
      this.shadowSupported &&
      lens === 0 &&
      (this.structCompactCount > 0 || this.treeCompactCount > 0)
    );
    const rawShadowStrength = useShadows
      ? Math.max(0.0, (1.0 - atm.nightMix * 0.62) * (1.0 - atm.cloudMix * 0.45) * 0.54)
      : 0.0;
    const renderShadowPass = useShadows && rawShadowStrength > 0.02;
    const shadowStrength = renderShadowPass ? rawShadowStrength : 0.0;

    // Pass 0.5: Directional Depth-Only Shadow Map (1024x1024 PCF)
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (renderShadowPass) {
      const halfSpan = Math.max(36, Math.min(82, cam.dist * 0.72));
      const lookX = cam.tx;
      const lookY = 2.0;
      const lookZ = cam.tz;
      const sunPos = [
        lookX + atm.sunDir[0] * 120.0,
        lookY + atm.sunDir[1] * 120.0,
        lookZ + atm.sunDir[2] * 120.0
      ];
      const lProj = mat4Ortho(-halfSpan, halfSpan, -halfSpan, halfSpan, 15.0, 260.0);
      const lView = mat4LookAt(sunPos, [lookX, lookY, lookZ], [0, 1, 0]);
      this.lightViewProj = mat4Mul(lProj, lView);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.8, 1.8);

      if (this.structCompactCount > 0) {
        gl.useProgram(this.progShadowStruct);
        gl.uniformMatrix4fv(this.uSdS.uLightViewProj, false, this.lightViewProj);
        gl.uniform1f(this.uSdS.uN, this.gridN);
        gl.uniform1f(this.uSdS.uSliceMax, sliceMax);
        gl.bindVertexArray(this.vaoStruct);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, this.archVertCount, this.structCompactCount);
      }
      if (this.treeCompactCount > 0) {
        gl.useProgram(this.progShadowTree);
        gl.uniformMatrix4fv(this.uSdT.uLightViewProj, false, this.lightViewProj);
        gl.uniform1f(this.uSdT.uN, this.gridN);
        gl.uniform1f(this.uSdT.uSliceMax, sliceMax);
        gl.uniform1f(this.uSdT.uTime, tSec);
        gl.uniform1f(this.uSdT.uWindStrength, atm.windStrength);
        gl.bindVertexArray(this.vaoTree);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, this.treeVertCount, this.treeCompactCount);
      }

      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
      gl.enable(gl.BLEND);
    }

    gl.clearColor(atm.fogCol[0], atm.fogCol[1], atm.fogCol[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Pass 0: Sky Dome
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.progSky);
    gl.uniform3fv(this.uSky.uSkyZenith, atm.skyZenith);
    gl.uniform3fv(this.uSky.uSkyHorizon, atm.skyHorizon);
    gl.uniform1f(this.uSky.uNightMix, atm.nightMix);
    gl.uniform1f(this.uSky.uTime, tSec);
    gl.uniform1f(this.uSky.uYaw, cam.yaw);
    gl.uniform1f(this.uSky.uInCat, inCat ? 1.0 : 0.0);
    gl.uniform1f(this.uSky.uCloudMix, atm.cloudMix);
    gl.bindVertexArray(this.vaoSky);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    if (this.shadowSupported && this.shadowTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    }

    if (this.terrainGeoReady && sliceMax !== this.lastSkirtSliceMax) {
      this._updateSkirtBuffer(sliceMax);
    }

    // Pass 1: Continuous Heightmap Terrain (with 3x3 PCF shadow map, slope rock, curved cobblestone alleys)
    if (this.terrainGeoReady) {
      gl.useProgram(this.progTerrain);
      gl.uniformMatrix4fv(this.uT.uViewProj, false, cam.viewProj);
      gl.uniformMatrix4fv(this.uT.uLightViewProj, false, this.lightViewProj);
      gl.uniform3fv(this.uT.uCamPos, cam.eye);
      gl.uniform1f(this.uT.uN, this.gridN);
      gl.uniform1f(this.uT.uSliceMax, sliceMax);
      gl.uniform1i(this.uT.uLens, lens);
      gl.uniform1f(this.uT.uTime, tSec);
      gl.uniform3fv(this.uT.uSunColor, atm.sunCol);
      gl.uniform3fv(this.uT.uSunDir, atm.sunDir);
      gl.uniform3fv(this.uT.uFogColor, atm.fogCol);
      gl.uniform1i(this.uT.uShadowMap, 0);
      gl.uniform1f(this.uT.uShadowStrength, shadowStrength);
      gl.uniform1f(this.uT.uNightMix, atm.nightMix);
      gl.uniform1f(this.uT.uFogDensity, atm.fogDensity);
      gl.uniform1f(this.uT.uSnowMix, atm.snowMix);
      gl.uniform1f(this.uT.uRainMix, atm.rainMix);
      gl.bindVertexArray(this.vaoTerrain);
      gl.drawElements(gl.TRIANGLES, this.terrainIdxCount, gl.UNSIGNED_INT, 0);
    }

    // Pass 1b: Continuous Geological Cutaway Strata Skirt & Bottom Bedrock Cap
    if (this.skirtVertCount > 0) {
      gl.useProgram(this.progSkirt);
      gl.uniformMatrix4fv(this.uSkirt.uViewProj, false, cam.viewProj);
      gl.uniform3fv(this.uSkirt.uCamPos, cam.eye);
      gl.uniform1f(this.uSkirt.uFogDensity, atm.fogDensity);
      gl.uniform3fv(this.uSkirt.uSunDir, atm.sunDir);
      gl.uniform3fv(this.uSkirt.uSunColor, atm.sunCol);
      gl.uniform3fv(this.uSkirt.uFogColor, atm.fogCol);
      gl.uniform1f(this.uSkirt.uNightMix, atm.nightMix);
      gl.uniform1f(this.uSkirt.uTime, tSec);
      gl.uniform1i(this.uSkirt.uLens, lens);
      gl.bindVertexArray(this.vaoSkirt);
      gl.drawArrays(gl.TRIANGLES, 0, this.skirtVertCount);
    }

    // Pass 2: Fallback Soft Ground Shadows (only when depth shadow map is disabled or unsupported)
    if (!useShadows && this.structCompactCount > 0) {
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.0);
      gl.useProgram(this.progShadow);
      gl.uniformMatrix4fv(this.uSh.uViewProj, false, cam.viewProj);
      gl.uniform1f(this.uSh.uN, this.gridN);
      gl.uniform1f(this.uSh.uSliceMax, sliceMax);
      gl.uniform3fv(this.uSh.uSunDir, atm.sunDir);
      gl.uniform1f(this.uSh.uShadowAlpha, atm.shadowAlpha);
      gl.bindVertexArray(this.vaoShadow);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.structCompactCount);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
    }

    // Pass 3: Compact Multi-Part European Old-Town Procedural Architecture
    if (this.structCompactCount > 0) {
      gl.useProgram(this.progStruct);
      gl.uniformMatrix4fv(this.uS.uViewProj, false, cam.viewProj);
      gl.uniformMatrix4fv(this.uS.uLightViewProj, false, this.lightViewProj);
      gl.uniform3fv(this.uS.uCamPos, cam.eye);
      gl.uniform1f(this.uS.uN, this.gridN);
      gl.uniform1f(this.uS.uSliceMax, sliceMax);
      gl.uniform1i(this.uS.uLens, lens);
      gl.uniform1f(this.uS.uTime, tSec);
      gl.uniform3fv(this.uS.uSunColor, atm.sunCol);
      gl.uniform3fv(this.uS.uSunDir, atm.sunDir);
      gl.uniform3fv(this.uS.uFogColor, atm.fogCol);
      gl.uniform1i(this.uS.uShadowMap, 0);
      gl.uniform1f(this.uS.uShadowStrength, shadowStrength);
      gl.uniform1f(this.uS.uNightMix, atm.nightMix);
      gl.uniform1f(this.uS.uFogDensity, atm.fogDensity);
      gl.uniform1f(this.uS.uSnowMix, atm.snowMix);
      gl.uniform1f(this.uS.uRainMix, atm.rainMix);
      gl.bindVertexArray(this.vaoStruct);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.archVertCount, this.structCompactCount);
    }

    // Pass 4: Compact Woodland Trees
    if (this.treeCompactCount > 0) {
      gl.useProgram(this.progTree);
      gl.uniformMatrix4fv(this.uTr.uViewProj, false, cam.viewProj);
      gl.uniformMatrix4fv(this.uTr.uLightViewProj, false, this.lightViewProj);
      gl.uniform3fv(this.uTr.uCamPos, cam.eye);
      gl.uniform1f(this.uTr.uN, this.gridN);
      gl.uniform1f(this.uTr.uSliceMax, sliceMax);
      gl.uniform1i(this.uTr.uLens, lens);
      gl.uniform1f(this.uTr.uTime, tSec);
      gl.uniform3fv(this.uTr.uSunColor, atm.sunCol);
      gl.uniform3fv(this.uTr.uSunDir, atm.sunDir);
      gl.uniform3fv(this.uTr.uFogColor, atm.fogCol);
      gl.uniform1i(this.uTr.uShadowMap, 0);
      gl.uniform1f(this.uTr.uShadowStrength, shadowStrength);
      gl.uniform1f(this.uTr.uNightMix, atm.nightMix);
      gl.uniform1f(this.uTr.uFogDensity, atm.fogDensity);
      gl.uniform1f(this.uTr.uWindStrength, atm.windStrength);
      gl.uniform1f(this.uTr.uSnowMix, atm.snowMix);
      gl.bindVertexArray(this.vaoTree);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.treeVertCount, this.treeCompactCount);
    }

    // Pass 5: Citizens
    if (this.agentCount > 0) {
      gl.useProgram(this.progAgent);
      gl.uniformMatrix4fv(this.uA.uViewProj, false, cam.viewProj);
      gl.uniform1f(this.uA.uN, this.gridN);
      gl.uniform1f(this.uA.uSliceMax, sliceMax);
      gl.uniform1i(this.uA.uLens, lens);
      gl.uniform1f(this.uA.uNightMix, atm.nightMix);
      gl.uniform1f(this.uA.uTime, tSec);
      gl.uniform3fv(this.uA.uSunDir, atm.sunDir);
      gl.bindVertexArray(this.vaoAgent);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.citizenVertCount, this.agentCount);
    }

    // Pass 5.5: Translucent Curved River Water Surface (with Fresnel, Foam & Bridge Shadows)
    if (this.terrainGeoReady && this.waterIdxCount > 0) {
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.useProgram(this.progWater);
      gl.uniformMatrix4fv(this.uW.uViewProj, false, cam.viewProj);
      gl.uniformMatrix4fv(this.uW.uLightViewProj, false, this.lightViewProj);
      gl.uniform3fv(this.uW.uCamPos, cam.eye);
      gl.uniform1f(this.uW.uN, this.gridN);
      gl.uniform1f(this.uW.uTime, tSec);
      gl.uniform1f(this.uW.uFogDensity, atm.fogDensity);
      gl.uniform1f(this.uW.uRainMix, atm.rainMix);
      gl.uniform3fv(this.uW.uSunDir, atm.sunDir);
      gl.uniform3fv(this.uW.uSunColor, atm.sunCol);
      gl.uniform3fv(this.uW.uFogColor, atm.fogCol);
      gl.uniform3fv(this.uW.uSkyZenith, atm.skyZenith);
      gl.uniform3fv(this.uW.uSkyHorizon, atm.skyHorizon);
      gl.uniform1i(this.uW.uShadowMap, 0);
      gl.uniform1f(this.uW.uShadowStrength, shadowStrength);
      gl.uniform1f(this.uW.uNightMix, atm.nightMix);
      gl.uniform1i(this.uW.uLens, lens);
      gl.uniform1f(this.uW.uSliceMax, sliceMax);
      gl.bindVertexArray(this.vaoWater);
      gl.drawElements(gl.TRIANGLES, this.waterIdxCount, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
    }

    // Pass 6: Particles
    gl.depthMask(false);
    gl.useProgram(this.progParticle);
    gl.uniformMatrix4fv(this.uP.uViewProj, false, cam.viewProj);
    gl.uniform1f(this.uP.uPointScale, 120.0 / Math.max(20.0, cam.dist));
    gl.bindVertexArray(this.vaoParticle);
    gl.drawArrays(gl.POINTS, 0, this.maxParticles);
    gl.depthMask(true);
    gl.bindVertexArray(null);

    // 2D HUD Overlay
    const ctx = this.hudCtx;
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Non-verbal social drama markers
    if (showDrama && this.lastDramaView && this.dramaCount > 0) {
      const bob = Math.sin(nowMs * 0.004) * 2.5;
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.dramaCount; i++) {
        const o = i * this.dramaStride;
        const fx = this.lastDramaView[o];
        const fy = this.lastDramaView[o + 1];
        const wy = this.lastDramaView[o + 2];
        const kind = Math.floor(this.lastDramaView[o + 3]);
        const icon = DRAMA_ICONS[kind];
        if (!icon || fx >= sliceMax || fy >= sliceMax) continue;
        const sp = this.projectWorldToScreen(cam, fx - this.gridN * 0.5, wy + 0.55, fy - this.gridN * 0.5);
        if (!sp || sp[0] < -20 || sp[0] > this.viewW + 20 || sp[1] < -20 || sp[1] > this.viewH + 20) continue;
        const bx = sp[0], by = sp[1] - 12 + bob * ((i & 1) ? 1 : -1);
        ctx.fillStyle = 'rgba(13, 17, 23, 0.80)';
        ctx.strokeStyle = DRAMA_COLORS[kind] || 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillText(icon, bx, by + 0.5);
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    if (focusActive && f[F.ACTIVE] > 0.5 && f[F.FX] < sliceMax && f[F.FY] < sliceMax) {
      const fp = this.projectWorldToScreen(cam, f[F.FX] - this.gridN * 0.5, f[F.WORLD_Y] + 0.8, f[F.FY] - this.gridN * 0.5);
      // Glowing dashed bond arc connecting focused resident & bonded partner
      if (fp && f.length > F.PARTNER_WY && f[F.PARTNER_FX] >= 0 && f[F.PARTNER_FY] >= 0 && f[F.PARTNER_FX] < sliceMax && f[F.PARTNER_FY] < sliceMax) {
        const pp = this.projectWorldToScreen(cam, f[F.PARTNER_FX] - this.gridN * 0.5, f[F.PARTNER_WY] + 0.65, f[F.PARTNER_FY] - this.gridN * 0.5);
        if (pp) {
          const midX = (fp[0] + pp[0]) * 0.5;
          const dist2d = Math.hypot(pp[0] - fp[0], pp[1] - fp[1]);
          const arch = Math.min(86, Math.max(24, dist2d * 0.28));
          const midY = (fp[1] + pp[1]) * 0.5 - arch;
          ctx.save();
          ctx.strokeStyle = 'rgba(147, 197, 253, 0.34)';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(fp[0], fp[1]);
          ctx.quadraticCurveTo(midX, midY, pp[0], pp[1]);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(186, 230, 253, 0.94)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([6, 5]);
          ctx.lineDashOffset = -(nowMs * 0.025);
          ctx.beginPath();
          ctx.moveTo(fp[0], fp[1]);
          ctx.quadraticCurveTo(midX, midY, pp[0], pp[1]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.strokeStyle = 'rgba(147, 197, 253, 0.88)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(pp[0], pp[1], 7.5, 0, Math.PI * 2);
          ctx.stroke();

          const bKind = describeBondKind(f[F.BOND_KIND] || 0);
          const pid = Math.floor(f[F.BOND_PARTNER_ID] || 0);
          if (bKind && pid > 0) {
            const pTag = `${bKind} #${pid}`;
            ctx.font = '600 9.5px ui-monospace, sans-serif';
            const ptw = ctx.measureText(pTag).width + 10;
            const pbx = midX - ptw * 0.5;
            const pby = (fp[1] + 2 * midY + pp[1]) * 0.25 - 9;
            ctx.fillStyle = 'rgba(13, 23, 38, 0.88)';
            ctx.strokeStyle = 'rgba(147, 197, 253, 0.65)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(pbx, pby, ptw, 16, 8);
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#dbeafe';
            ctx.fillText(pTag, pbx + 5, pby + 11.5);
          }
          ctx.restore();
        }
      }

      if (showDrama && fp && f.length > F.FOLLOW_STANCE && f[F.FOLLOW_ID] > 0 && f[F.FOLLOW_FX] >= 0 && f[F.FOLLOW_FY] >= 0 && f[F.FOLLOW_FX] < sliceMax && f[F.FOLLOW_FY] < sliceMax) {
        const gp = this.projectWorldToScreen(cam, f[F.FOLLOW_FX] - this.gridN * 0.5, f[F.FOLLOW_WY] + 0.65, f[F.FOLLOW_FY] - this.gridN * 0.5);
        if (gp) {
          const midX = (fp[0] + gp[0]) * 0.5;
          const dist2d = Math.hypot(gp[0] - fp[0], gp[1] - fp[1]);
          const arch = Math.min(64, Math.max(16, dist2d * 0.22));
          const midY = (fp[1] + gp[1]) * 0.5 - arch;
          ctx.save();
          ctx.strokeStyle = f[F.FOLLOW_STANCE] > 0 ? 'rgba(248, 113, 113, 0.58)' : 'rgba(251, 191, 36, 0.58)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          ctx.moveTo(fp[0], fp[1]);
          ctx.quadraticCurveTo(midX, midY, gp[0], gp[1]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      if (fp) {
        const pulse = 1.0 + 0.22 * Math.sin(nowMs * 0.006);
        ctx.strokeStyle = 'rgba(255, 224, 118, 0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(fp[0], fp[1], 11 * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(124, 196, 181, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(fp[0], fp[1], 17 * pulse, 0, Math.PI * 2); ctx.stroke();

        const fSexMark = getFocusSex(f) === 'male' ? '♂' : '♀';
        const tag = `#${Math.floor(f[F.ID])} · ${Math.floor(f[F.AGE_YEARS])}歳${fSexMark}`;
        ctx.font = '600 10.5px ui-monospace, sans-serif';
        const tw = ctx.measureText(tag).width + 12;
        const bx = fp[0] - tw * 0.5, by = fp[1] - 32;
        ctx.fillStyle = 'rgba(13, 17, 23, 0.86)';
        ctx.strokeStyle = 'rgba(240, 194, 110, 0.72)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 18, 5);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffe9b5';
        ctx.fillText(tag, bx + 6, by + 12.5);
      }
    }
    if (selectedTile && selectedTile.x < sliceMax && selectedTile.y < sliceMax) {
      const p = this.projectWorldToScreen(cam, selectedTile.x - this.gridN * 0.5, 2.5, selectedTile.y - this.gridN * 0.5);
      if (p) {
        ctx.strokeStyle = '#7cc4b5'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (inCat) {
      const p = this.projectWorldToScreen(cam, t[T.CAT_CX] - this.gridN * 0.5, 2.5, t[T.CAT_CY] - this.gridN * 0.5);
      if (p) {
        const rad = t[T.CAT_RAD] * (0.35 + 0.85 * t[T.CAT_PROG]) * (this.viewH / Math.max(40, cam.dist)) * 1.1;
        const g = ctx.createRadialGradient(p[0], p[1], 2, p[0], p[1], rad);
        if (Math.floor(t[T.CAT_KIND] || 0) === 5) {
          g.addColorStop(0, 'rgba(70, 195, 255, 0.42)');
          g.addColorStop(0.7, 'rgba(35, 130, 220, 0.16)');
          g.addColorStop(1, 'rgba(35, 130, 220, 0)');
        } else {
          g.addColorStop(0, 'rgba(255, 110, 75, 0.42)');
          g.addColorStop(0.7, 'rgba(220, 50, 50, 0.16)');
          g.addColorStop(1, 'rgba(220, 50, 50, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Ephemeral overhead speech bubbles: solo monologue, direct focus-neighbor dialogue, and bystander overhear
    const ohb = state.overheardBubble;
    if (showDrama && ohb && ohb.aPos) {
      const mode = ohb.mode || 'overhear';
      const drawBubble = (sx, sy, label, line, alpha, accent) => {
        if (alpha <= 0.02 || !line) return;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = '600 9px ui-monospace, sans-serif';
        const lw = ctx.measureText(label).width;
        ctx.font = '500 10.5px sans-serif';
        const tw = ctx.measureText(line).width;
        const bw = Math.max(88, Math.max(lw, tw) + 16);
        const bh = 34;
        const x = Math.max(12, Math.min(this.viewW - bw - 12, sx - bw * 0.5));
        const y = Math.max(54, Math.min(this.viewH - bh - 56, sy - bh));
        ctx.fillStyle = 'rgba(13, 19, 30, 0.90)';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, 7);
        ctx.fill();
        ctx.stroke();
        // Pointer triangle
        const px = Math.max(x + 12, Math.min(x + bw - 12, sx));
        ctx.beginPath();
        ctx.moveTo(px - 5, y + bh);
        ctx.lineTo(px + 5, y + bh);
        ctx.lineTo(px, y + bh + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.font = '600 9px ui-monospace, sans-serif';
        ctx.fillText(label, x + 8, y + 12.5);
        ctx.fillStyle = '#eef2f7';
        ctx.font = '500 10.5px sans-serif';
        ctx.fillText(line, x + 8, y + 26.5);
        ctx.restore();
      };

      const pA = this.projectWorldToScreen(cam, ohb.aPos.fx - this.gridN * 0.5, ohb.aPos.wy + 1.05, ohb.aPos.fy - this.gridN * 0.5);
      if (mode === 'solo') {
        if (pA) {
          const accentSolo = ohb.urgent ? 'rgba(251, 146, 60, 0.92)' : 'rgba(240, 194, 110, 0.92)';
          drawBubble(pA[0], pA[1] - 42, ohb.aLabel, ohb.aLine, ohb.alphaA, accentSolo);
        }
      } else if (ohb.bPos) {
        const pB = this.projectWorldToScreen(cam, ohb.bPos.fx - this.gridN * 0.5, ohb.bPos.wy + 1.05, ohb.bPos.fy - this.gridN * 0.5);
        if (pA || pB) {
          const focusIsA = mode === 'direct' && ohb.focusSide !== 'B';
          const focusIsB = mode === 'direct' && ohb.focusSide === 'B';
          let ax = pA ? pA[0] : (pB[0] - 80);
          let ay = pA ? pA[1] - (focusIsA ? 42 : 30) : pB[1] - 68;
          let bx = pB ? pB[0] : (pA[0] + 80);
          let by = pB ? pB[1] - (focusIsB ? 42 : 30) : pA[1] + 6;
          if (Math.hypot(ax - bx, ay - by) < 120) {
            if (focusIsB) {
              ay -= 38;
              by -= 2;
            } else {
              ay -= 42;
              by += 6;
            }
          }
          const accentA = mode === 'direct'
            ? (focusIsA ? (ohb.urgent ? 'rgba(251, 146, 60, 0.92)' : 'rgba(240, 194, 110, 0.92)') : 'rgba(124, 196, 181, 0.88)')
            : (ohb.urgent ? 'rgba(251, 191, 36, 0.85)' : 'rgba(147, 197, 253, 0.80)');
          const accentB = mode === 'direct'
            ? (focusIsB ? (ohb.urgent ? 'rgba(251, 146, 60, 0.92)' : 'rgba(240, 194, 110, 0.92)') : 'rgba(124, 196, 181, 0.88)')
            : (ohb.urgent ? 'rgba(253, 186, 116, 0.85)' : 'rgba(124, 196, 181, 0.80)');
          drawBubble(ax, ay, ohb.aLabel, ohb.aLine, ohb.alphaA, accentA);
          if (ohb.showB) {
            drawBubble(bx, by, ohb.bLabel, ohb.bLine, ohb.alphaB, accentB);
          }
        }
      }
    }

    return atm;
  }
}
