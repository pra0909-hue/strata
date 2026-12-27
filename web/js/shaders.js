export function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'Shader error');
  }
  return sh;
}

export function linkProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || 'Link error');
  }
  return p;
}

function pushTriOutward(out, a, b, c, ctr, extra) {
  const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
  const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
  let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  const mx = (a[0]+b[0]+c[0])/3 - ctr[0];
  const my = (a[1]+b[1]+c[1])/3 - ctr[1];
  const mz = (a[2]+b[2]+c[2])/3 - ctr[2];
  let p1 = a, p2 = b, p3 = c;
  if (nx*mx + ny*my + nz*mz < 0) {
    p2 = c; p3 = b;
    nx = -nx; ny = -ny; nz = -nz;
  }
  for (const p of [p1, p2, p3]) {
    out.push(p[0], p[1], p[2], nx, ny, nz);
    if (extra) {
      for (let i = 0; i < extra.length; i++) out.push(extra[i]);
    }
  }
}

function pushBox(out, x0, y0, z0, x1, y1, z1, extra, skipBottom = true) {
  const ctr = [(x0+x1)*0.5, (y0+y1)*0.5, (z0+z1)*0.5];
  const quad = (a, b, c, d) => {
    pushTriOutward(out, a, b, c, ctr, extra);
    pushTriOutward(out, a, c, d, ctr, extra);
  };
  quad([x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]);
  if (!skipBottom) quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]);
  quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]);
  quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]);
  quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]);
  quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]);
}

function pushRoofPyramid(out, hx, hz, yBase, yPeak, ridgeX, extra) {
  const ctr = [0, yBase + (yPeak - yBase) * 0.25, 0];
  const bl = [-hx, yBase, hz], br = [hx, yBase, hz], tr = [hx, yBase, -hz], tl = [-hx, yBase, -hz];
  const rL = [-ridgeX, yPeak, 0], rR = [ridgeX, yPeak, 0];
  if (ridgeX < 0.01) {
    const apex = [0, yPeak, 0];
    pushTriOutward(out, bl, br, apex, ctr, extra);
    pushTriOutward(out, br, tr, apex, ctr, extra);
    pushTriOutward(out, tr, tl, apex, ctr, extra);
    pushTriOutward(out, tl, bl, apex, ctr, extra);
  } else {
    pushTriOutward(out, bl, br, rR, ctr, extra);
    pushTriOutward(out, bl, rR, rL, ctr, extra);
    pushTriOutward(out, tr, tl, rL, ctr, extra);
    pushTriOutward(out, tr, rL, rR, ctr, extra);
    pushTriOutward(out, br, tr, rR, ctr, extra);
    pushTriOutward(out, tl, bl, rL, ctr, extra);
  }
}

export function create3DBoxGeometry() {
  const verts = [];
  pushBox(verts, -0.5, 0, -0.5, 0.5, 1, 0.5, null, true);
  return new Float32Array(verts);
}

export function createArchitecturalMesh() {
  const v = [];
  pushBox(v, -0.50, -0.14, -0.50, 0.50, 0.12, 0.50, [0.0, 0.0], true);
  pushBox(v, -0.44, 0.12, -0.44, 0.44, 0.82, 0.44, [1.0, 0.0], true);
  pushBox(v, -0.51, 0.80, -0.51, 0.51, 0.88, 0.51, [2.0, 0.0], false);
  pushRoofPyramid(v, 0.55, 0.55, 0.87, 1.24, 0.52, [3.0, 1.0]);
  pushBox(v, 0.14, 0.86, -0.22, 0.30, 1.32, -0.06, [4.0, 0.0], true);
  return new Float32Array(v);
}

// Tapered trunk (part=0) + 2 stacked hexagonal canopy tiers (part=1), 7 floats/vert
function pushHexCone(out, rBase, rTop, yBase, yTop, sides, part) {
  const ctr = [0, (yBase + yTop) * 0.45, 0];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p00 = [Math.cos(a0) * rBase, yBase, Math.sin(a0) * rBase];
    const p10 = [Math.cos(a1) * rBase, yBase, Math.sin(a1) * rBase];
    if (rTop <= 0.001) {
      const apex = [0, yTop, 0];
      pushTriOutward(out, p00, p10, apex, ctr, [part]);
    } else {
      const p01 = [Math.cos(a0) * rTop, yTop, Math.sin(a0) * rTop];
      const p11 = [Math.cos(a1) * rTop, yTop, Math.sin(a1) * rTop];
      pushTriOutward(out, p00, p10, p11, ctr, [part]);
      pushTriOutward(out, p00, p11, p01, ctr, [part]);
    }
    pushTriOutward(out, [0, yBase, 0], p10, p00, ctr, [part]);
  }
}

export function createTreeMesh() {
  const v = [];
  pushBox(v, -0.075, -0.08, -0.075, 0.075, 0.42, 0.075, [0.0], true);
  pushHexCone(v, 0.42, 0.08, 0.34, 0.96, 6, 1.0);
  pushHexCone(v, 0.30, 0.0, 0.72, 1.38, 6, 1.0);
  return new Float32Array(v);
}

export function createCitizenMesh() {
  const v = [];
  const ctrB = [0, 0.18, 0];
  const r0 = 0.16, r1 = 0.09, y0 = 0.0, y1 = 0.36;
  const ring0 = [[r0,y0,r0],[-r0,y0,r0],[-r0,y0,-r0],[r0,y0,-r0]];
  const ring1 = [[r1,y1,r1],[-r1,y1,r1],[-r1,y1,-r1],[r1,y1,-r1]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushTriOutward(v, ring0[i], ring0[j], ring1[j], ctrB, null);
    pushTriOutward(v, ring0[i], ring1[j], ring1[i], ctrB, null);
  }
  pushTriOutward(v, ring1[0], ring1[1], ring1[2], ctrB, null);
  pushTriOutward(v, ring1[0], ring1[2], ring1[3], ctrB, null);
  pushBox(v, -0.085, 0.36, -0.085, 0.085, 0.52, 0.085, null, true);
  return new Float32Array(v);
}

export function createGroundQuadGeometry() {
  return new Float32Array([
    -0.5,-0.5,  -0.5,0.5,  0.5,0.5,
    -0.5,-0.5,   0.5,0.5,  0.5,-0.5
  ]);
}

/* --- Pass 0: Procedural Sky Dome & Twinkling Starfield --- */
export const SKY_VS = `#version 300 es
precision highp float;
precision highp int;
out vec2 vUv;
void main() {
  vec2 pos = vec2(float((gl_VertexID << 1) & 2) * 2.0 - 1.0, float(gl_VertexID & 2) * 2.0 - 1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.999, 1.0);
}
`;

export const SKY_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uNightMix;
uniform float uTime;
uniform float uYaw;
uniform float uInCat;
uniform float uCloudMix;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyZenith, pow(h, 0.62));
  float glow = exp(-pow((h - 0.14) * 5.2, 2.0));
  col += (uInCat > 0.5 ? vec3(0.35, 0.08, 0.06) : vec3(0.14, 0.11, 0.10)) * glow * (1.0 - 0.65 * uNightMix);

  if (uCloudMix > 0.05) {
    vec3 overcast = mix(vec3(0.36, 0.40, 0.46), vec3(0.11, 0.13, 0.18), uNightMix);
    float band = 0.5 + 0.5 * sin((vUv.x + uYaw * 0.2) * 14.0 + uTime * 0.18) * cos(vUv.y * 9.0);
    col = mix(col, overcast * (0.88 + 0.18 * band), clamp(uCloudMix * 0.68, 0.0, 0.78));
  }

  if (uNightMix > 0.25 && h > 0.28 && uCloudMix < 0.55) {
    vec2 sp = floor(vec2(vUv.x + uYaw * 0.15, vUv.y) * vec2(190.0, 110.0));
    float st = hash21(sp);
    if (st > 0.992) {
      float tw = 0.5 + 0.5 * sin(uTime * (2.0 + st * 4.0) + st * 62.8);
      col += vec3(0.82, 0.88, 1.0) * tw * (1.0 - uCloudMix * 1.4) * smoothstep(0.25, 0.85, uNightMix) * smoothstep(0.28, 0.65, h);
    }
  }
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 1: Living Terrain, Flowing River, Cobblestone, Weather & Night Hearths --- */
export const TERRAIN_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aTileA;   // elev, water, fert, trail
layout(location = 3) in vec4 aTileB;   // scar, strata, kScent, kFear
layout(location = 4) in vec4 aStructC; // gScar, bonds, bondMask, topoCode
layout(location = 5) in vec4 aStructD; // dialect, tileRumor, occHeat, patina

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform vec3 uCamPos;
uniform float uN;
uniform float uSliceMax;
uniform int uLens;
uniform float uTime;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uNightMix;
uniform float uFogDensity;

out vec3 vColor;
out vec3 vNorm;
out vec3 vWorldPos;
out vec4 vLightPos;
out float vVertFrac;
out float vIsCutaway;
out float vStrata;
out float vWater;
out float vTrail;
out float vIsCourtyard;
out float vOccHeat;
out float vRumor;
out float vFog;
out vec2 vGridPos;

vec3 hsl2rgb(float h, float s, float l) {
  vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (rgb - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}

void main() {
  float id = float(gl_InstanceID);
  float gx = mod(id, uN);
  float gz = floor(id / uN);

  if (gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float elev = aTileA.x;
  float water = aTileA.y;
  float fert = aTileA.z;
  float trail = aTileA.w;
  float scar = aTileB.x;
  float strata = aTileB.y;
  float kScent = aTileB.z;
  float kFear = aTileB.w;
  float dialect = aStructD.x;
  float tileRumor = aStructD.y;
  bool isCourtyard = aStructC.w < -0.5;
  bool isCutEdge = (gx <= 0.5 || gz <= 0.5 || gx >= uSliceMax - 1.5 || gz >= uSliceMax - 1.5);

  float strataLift = (water <= 0.68) ? min(1.8, strata * 0.55) : 0.0;
  float waterWave = (water > 0.68 && aPos.y > 0.5) ? (0.045 * sin(uTime * 1.9 + gx * 0.55 + gz * 0.42) + 0.025 * cos(uTime * 1.4 - gx * 0.35 + gz * 0.72)) : 0.0;
  float topY = elev * 5.2 + strataLift + waterWave;
  float botY = isCutEdge ? -5.8 : (topY - 2.0);

  vec3 worldPos = vec3(
    (gx - uN * 0.5) + aPos.x * 1.003,
    mix(botY, topY, aPos.y),
    (gz - uN * 0.5) + aPos.z * 1.003
  );
  gl_Position = uViewProj * vec4(worldPos, 1.0);
  vLightPos = uLightViewProj * vec4(worldPos, 1.0);

  vec3 topCol;
  if (uLens == 1) {
    if (water > 0.68) topCol = vec3(0.06, 0.16, 0.25);
    else if (isCourtyard) topCol = vec3(0.24, 0.88, 0.64);
    else if (trail > 0.52) topCol = vec3(0.32, 0.30, 0.26);
    else topCol = vec3(0.11, 0.14, 0.18);
  } else if (uLens == 2) {
    topCol = vec3(clamp(0.12 + scar * 0.86 + trail * 0.25, 0.0, 1.0),
                  clamp(0.15 + trail * 0.72 - scar * 0.10, 0.0, 1.0),
                  clamp(0.19 + water * 0.55 + trail * 0.20, 0.0, 1.0));
  } else if (uLens == 3) {
    topCol = vec3(clamp(0.11 + kFear * 0.88, 0.0, 1.0),
                  clamp(0.13 + kScent * 0.78, 0.0, 1.0),
                  clamp(0.19 + kScent * 0.42 + kFear * 0.28, 0.0, 1.0));
  } else if (uLens == 4) {
    float s = clamp(strata / 2.2, 0.0, 1.0);
    topCol = water > 0.68 ? vec3(0.07, 0.14, 0.22) : vec3(0.10 + s * 0.76, 0.12 + s * 0.52, 0.16 + s * 0.80);
  } else if (uLens == 5) {
    if (water > 0.68) topCol = vec3(0.07, 0.14, 0.22);
    else {
      vec3 westCol = vec3(0.20, 0.33, 0.54);
      vec3 eastCol = vec3(0.60, 0.30, 0.22);
      topCol = mix(westCol, eastCol, clamp(dialect * 0.5 + 0.5, 0.0, 1.0)) * (isCourtyard ? 1.25 : 0.72);
      float rm = abs(tileRumor);
      vec3 rCol = tileRumor >= 0.0 ? vec3(1.0, 0.82, 0.34) : vec3(0.42, 0.88, 1.0);
      topCol = mix(topCol, rCol, clamp(rm * 1.15, 0.0, 0.92));
    }
  } else {
    if (water > 0.68) {
      float foam = smoothstep(0.75, 0.68, water) * (0.5 + 0.5 * sin(uTime * 2.4 + gx * 1.3 + gz * 0.9));
      topCol = mix(vec3(0.10, 0.26, 0.38), vec3(0.20, 0.46, 0.58), clamp(1.0 - water, 0.0, 1.0));
      topCol = mix(topCol, vec3(0.72, 0.86, 0.92), foam * 0.28);
    } else if (isCourtyard) {
      topCol = vec3(0.28, 0.56, 0.42);
    } else {
      float h = (114.0 - scar * 88.0 - trail * 56.0) / 360.0;
      float sat = max(0.08, 0.29 * fert * (1.0 - scar * 0.7) - trail * 0.12);
      float lum = clamp(0.20 + fert * 0.14 + trail * 0.22 - scar * 0.09, 0.11, 0.54);
      topCol = hsl2rgb(fract(h + 1.0), sat, lum);
      if (strata > 0.20) topCol = mix(topCol, vec3(0.32, 0.27, 0.34), clamp(strata * 0.28, 0.0, 0.52));
    }
    topCol *= mix(uSunColor, vec3(0.55, 0.64, 0.82), uNightMix * 0.60);
  }

  float camDist = length(worldPos - uCamPos);
  float baseFog = clamp((camDist - 125.0) / 205.0, 0.0, 0.58);
  float wxFog = clamp((camDist - 55.0) / 145.0, 0.0, 0.72) * uFogDensity;
  vFog = clamp(max(baseFog, wxFog), 0.0, 0.78);
  vColor = topCol;
  vNorm = aNorm;
  vWorldPos = worldPos;
  vVertFrac = aPos.y;
  vIsCutaway = isCutEdge ? 1.0 : 0.0;
  vStrata = strata;
  vWater = water;
  vTrail = trail;
  vIsCourtyard = isCourtyard ? 1.0 : 0.0;
  vOccHeat = aStructD.z;
  vRumor = tileRumor;
  vGridPos = vec2(gx, gz);
}
`;

export const TERRAIN_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vColor;
in vec3 vNorm;
in vec3 vWorldPos;
in vec4 vLightPos;
in float vVertFrac;
in float vIsCutaway;
in float vStrata;
in float vWater;
in float vTrail;
in float vIsCourtyard;
in float vOccHeat;
in float vRumor;
in float vFog;
in vec2 vGridPos;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform sampler2D uShadowMap;
uniform float uShadowStrength;
uniform float uNightMix;
uniform float uTime;
uniform int uLens;
uniform float uSnowMix;
uniform float uRainMix;
out vec4 outColor;

float sampleShadowPCF(vec4 lp, float ndl) {
  if (uShadowStrength <= 0.001) return 1.0;
  vec3 proj = (lp.xyz / max(0.0001, lp.w)) * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0 || proj.z < 0.0) return 1.0;
  float bias = max(0.0022, 0.0046 * (1.0 - ndl));
  vec2 texel = vec2(1.0 / 1024.0);
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
      lit += (proj.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return mix(1.0, lit / 9.0, clamp(uShadowStrength, 0.0, 0.65));
}

void main() {
  float ndl = max(0.0, dot(vNorm, uSunDir));
  float shadow = (uLens == 0 && vIsCutaway < 0.5) ? sampleShadowPCF(vLightPos, ndl) : 1.0;
  float light = 0.46 + 0.58 * ndl * shadow;
  vec3 col = vColor;

  if (vNorm.y < 0.5) {
    if (vIsCutaway > 0.5) {
      float depth = 1.0 - vVertFrac;
      float wave = 0.035 * sin(vGridPos.x * 0.28 + vGridPos.y * 0.24 + depth * 11.0);
      float d = clamp(depth + wave, 0.0, 1.0);
      vec3 ruinBand = vec3(0.48, 0.37, 0.60);
      vec3 sediment = vec3(0.25, 0.21, 0.19);
      vec3 clayBand = vec3(0.35, 0.25, 0.20);
      vec3 bedrock  = vec3(0.10, 0.11, 0.15);
      float ruinT = clamp(vStrata * 0.22, 0.0, 0.34);

      if (d < 0.07) col = vColor * 0.78;
      else if (d < 0.07 + ruinT) col = ruinBand * (0.86 + 0.14 * sin(d * 80.0));
      else if (d < 0.54) col = mix(sediment, clayBand, 0.35 + 0.35 * sin(d * 36.0));
      else col = mix(sediment * 0.7, bedrock, smoothstep(0.54, 0.94, d));

      if (vWater > 0.65 && d > 0.12 && d < 0.36) {
        float vein = 1.0 - abs(d - 0.24) / 0.12;
        col = mix(col, vec3(0.22, 0.66, 0.88), clamp(vein * 0.80, 0.0, 0.80));
      }
      col *= light;
    } else {
      col *= light * 0.72;
    }
  } else {
    col *= (0.68 + 0.36 * ndl) * mix(0.76, 1.0, shadow);

    if (uLens == 0) {
      if (vWater > 0.68) {
        vec3 rippleN = normalize(vec3(
          (0.16 + uRainMix * 0.12) * cos(uTime * 2.1 + vGridPos.x * 1.1 + vGridPos.y * 0.7),
          1.0,
          (0.16 + uRainMix * 0.12) * sin(uTime * 1.7 - vGridPos.x * 0.8 + vGridPos.y * 1.3)
        ));
        vec3 viewDir = normalize(uCamPos - vWorldPos);
        vec3 halfV = normalize(viewDir + uSunDir);
        float spec = pow(max(0.0, dot(rippleN, halfV)), 42.0) * shadow;
        float fres = pow(1.0 - max(0.0, dot(rippleN, viewDir)), 3.0);
        vec3 reflDir = reflect(-viewDir, rippleN);
        float skyH = clamp(reflDir.y * 0.85 + 0.15, 0.0, 1.0);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(skyH, 0.65));
        col = mix(col, skyRefl, fres * 0.58);
        col += mix(uSunColor, vec3(0.65, 0.78, 1.0), uNightMix) * spec * (0.72 - uRainMix * 0.25);
        float shoreFoam = smoothstep(0.77, 0.68, vWater) * (0.55 + 0.45 * sin(uTime * 2.6 + vGridPos.x * 1.9 + vGridPos.y * 1.4));
        col = mix(col, vec3(0.82, 0.91, 0.96), shoreFoam * (0.28 + uRainMix * 0.12));
      } else {
        if (vTrail > 0.32) {
          float cob = 0.92 + 0.08 * sin(vGridPos.x * 9.0) * cos(vGridPos.y * 9.0);
          col = mix(col, vec3(0.46, 0.42, 0.37) * cob * mix(0.78, 1.0, shadow), clamp((vTrail - 0.32) * 0.85, 0.0, 0.55));
        }
        if (uRainMix > 0.02) {
          vec3 viewDir = normalize(uCamPos - vWorldPos);
          vec3 halfV = normalize(viewDir + uSunDir);
          float wetSpec = pow(max(0.0, dot(vec3(0.0, 1.0, 0.0), halfV)), 18.0) * shadow;
          col *= (1.0 - 0.18 * uRainMix);
          col += vec3(0.32, 0.42, 0.52) * wetSpec * uRainMix * 0.24;
        }
        if (uSnowMix > 0.02) {
          float patchN = 0.75 + 0.25 * sin(vGridPos.x * 0.45 + vGridPos.y * 0.38);
          col = mix(col, vec3(0.84, 0.89, 0.96) * (0.58 + 0.42 * ndl * shadow), clamp(uSnowMix * 0.62 * patchN, 0.0, 0.72));
        }
        if (vIsCourtyard > 0.5 && uSnowMix < 0.45) {
          float gPatch = 0.5 + 0.5 * sin(vGridPos.x * 5.2 + vGridPos.y * 4.7);
          vec3 gardenCol = mix(vec3(0.24, 0.36, 0.21), vec3(0.42, 0.44, 0.22), gPatch * 0.65);
          col = mix(col, gardenCol * (0.64 + 0.36 * ndl * shadow), (1.0 - uSnowMix * 2.0) * 0.28);
        }
        if (vIsCourtyard > 0.5 && uNightMix > 0.18) {
          float flick = 0.82 + 0.18 * sin(uTime * 9.0 + vGridPos.x * 3.1 + vGridPos.y * 2.3);
          float hStr = smoothstep(0.18, 0.78, uNightMix) * (0.45 + 0.55 * vOccHeat) * flick;
          col += vec3(1.0, 0.58, 0.20) * hStr * 0.65;
        }
      }
    }
  }
  col = mix(col, uFogColor, vFog);
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 2: Compact Soft Radial Ground Shadows (struct_compact stride 20) --- */
export const SHADOW_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 aGeo;     // gx, gz, elev, water
layout(location = 2) in vec4 aStructA; // strata, mass, v, p
layout(location = 3) in vec4 aStructC; // gScar, bonds, bondMask, topoCode

uniform mat4 uViewProj;
uniform float uN;
uniform float uSliceMax;
uniform vec3 uSunDir;

out vec2 vUv;

void main() {
  float gx = aGeo.x;
  float gz = aGeo.y;
  float elev = aGeo.z;
  float water = aGeo.w;
  float strata = aStructA.x;
  float mass = aStructA.y;
  float v = aStructA.z;
  float bonds = aStructC.y;
  float topoCode = aStructC.w;

  if (mass <= 0.001 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  bool isBridge = topoCode > 0.5 && topoCode < 1.5;
  bool isMega = topoCode > 2.5;

  float strataLift = (water <= 0.68) ? min(1.8, strata * 0.55) : 0.0;
  float baseY = elev * 5.2 + strataLift + 0.04;
  float h = isBridge ? 0.5 : ((0.9 + pow(v, 1.2) * (isMega ? 5.2 : 2.3)) * (1.0 + min(0.4, bonds * 0.1)));
  vec2 shift = -uSunDir.xz / max(0.35, uSunDir.y) * h * 0.32;

  vUv = aQuad * 2.0;
  vec3 wp = vec3(
    (gx - uN * 0.5) + shift.x + aQuad.x * 1.28,
    baseY,
    (gz - uN * 0.5) + shift.y + aQuad.y * 1.28
  );
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const SHADOW_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform float uShadowAlpha;
out vec4 outColor;
void main() {
  float d = dot(vUv, vUv);
  float soft = smoothstep(1.15, 0.12, d);
  if (soft <= 0.01) discard;
  outColor = vec4(0.02, 0.04, 0.08, uShadowAlpha * soft);
}
`;

/* --- Pass 3: Compact Multi-Part Procedural Architecture (struct_compact stride 20) --- */
export const STRUCT_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aPart;     // partId(0..4), param
layout(location = 3) in vec4 aGeo;      // gx, gz, elev, water
layout(location = 4) in vec4 aStructA;  // strata, mass, v, p
layout(location = 5) in vec4 aStructB;  // m, r, c, b
layout(location = 6) in vec4 aStructC;  // gScar, bonds, bondMask, topoCode
layout(location = 7) in vec4 aStructD;  // dialect, tileRumor, occHeat, patina

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform vec3 uCamPos;
uniform float uN;
uniform float uSliceMax;
uniform int uLens;
uniform float uTime;
uniform vec3 uSunColor;
uniform float uNightMix;
uniform float uFogDensity;

out vec3 vColor;
out vec3 vNorm;
out vec4 vLightPos;
out float vVertFrac;
out float vPart;
out float vFog;
out float vLumType;
out float vHeight;
out float vSeed;
out float vDialect;
out float vOccHeat;
out float vPatina;

vec3 hsl2rgb(float h, float s, float l) {
  vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (rgb - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}

void main() {
  float gx = aGeo.x;
  float gz = aGeo.y;
  float elev = aGeo.z;
  float water = aGeo.w;
  float strata = aStructA.x;
  float mass = aStructA.y;
  float v = aStructA.z;
  float p = aStructA.w;
  float m = aStructB.x;
  float r = aStructB.y;
  float c = aStructB.z;
  float b = aStructB.w;
  float gScar = aStructC.x;
  float bonds = aStructC.y;
  float bondMask = aStructC.z;
  float topoCode = aStructC.w;
  float dialect = aStructD.x;
  float tileRumor = aStructD.y;
  float occHeat = aStructD.z;
  float patina = aStructD.w;
  float tileId = gz * uN + gx;

  if (mass <= 0.001 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  bool isBridge = topoCode > 0.5 && topoCode < 1.5;
  bool isClosedBridge = isBridge && topoCode < 1.12;
  bool isDamagedBridge = isBridge && topoCode >= 1.12;
  bool isCorridor = topoCode > 1.5 && topoCode < 2.5;
  bool isMega = topoCode > 2.5;
  bool isGranary = topoCode > 0.18 && topoCode < 0.40;
  bool isOopart = (topoCode > 0.34 && topoCode < 0.46) || (topoCode > 1.04 && topoCode < 1.12) || (topoCode > 3.15);
  float partId = aPart.x;

  if (isBridge && partId > 2.5 && partId < 3.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (isDamagedBridge && partId > 3.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (!isMega && !isBridge && !isOopart && partId > 3.5 && m < 0.44) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float strataLift = (water <= 0.68) ? min(1.8, strata * 0.55) : 0.0;
  float baseY = elev * 5.2 + strataLift + (isClosedBridge ? 0.62 : (isDamagedBridge ? 0.44 : 0.0));

  float scaleW = isBridge ? 1.0 : (isMega ? 0.92 : (isCorridor ? 0.84 : (0.64 + (1.0 - v * 0.22) * 0.24 + c * 0.10)));
  float supportBoost = 1.0 + min(0.45, bonds * 0.14);
  float massScale = min(1.5, 0.50 + mass * 0.88);
  float megaBoost = isMega ? 2.15 : (isCorridor ? 0.78 : 1.0);
  float height = isBridge ? (isClosedBridge ? 0.50 : 0.38) : ((0.85 + pow(v, 1.25) * 4.2 * supportBoost * megaBoost) * massScale);

  vec3 lp = aPos;
  vec3 ln = aNorm;

  int bm = int(bondMask + 0.5);
  bool bridgeNS = (((bm & 4) != 0) || ((bm & 8) != 0)) && (((bm & 1) == 0) && ((bm & 2) == 0));
  bool nsAxis = (bondMask > 3.5 && bondMask < 12.5 && abs(bondMask - 4.0) < 0.5) || (abs(bondMask - 8.0) < 0.5) || (abs(bondMask - 12.0) < 0.5);
  if (nsAxis && (partId > 2.5 && partId < 3.5)) {
    lp = vec3(lp.z, lp.y, -lp.x);
    ln = vec3(ln.z, ln.y, -ln.x);
  }

  if (partId > 2.5 && partId < 3.5) {
    if (isMega) {
      if (lp.y > 1.0) { lp.x *= 0.08; lp.z *= 0.08; lp.y = 1.48; }
    } else if (dialect < -0.14) {
      if (lp.y > 1.0) { lp.x *= 0.28; lp.y = 1.18; }
    } else if (dialect <= 0.14) {
      if (lp.y > 1.0) { lp.y = 1.02; }
    } else {
      if (lp.y > 1.0) { lp.y = 1.28; }
    }
  }
  if (isBridge && partId < 0.5) {
    lp.x *= 0.44; lp.z *= 0.44;
    if (lp.y < 0.0) lp.y = -2.6;
  }
  if (isBridge && partId > 0.5 && partId < 1.5) {
    if (bridgeNS) { lp.x *= 0.84; lp.z *= 1.06; } else { lp.x *= 1.06; lp.z *= 0.84; }
    lp.y = mix(0.28, 0.86, lp.y) + (isClosedBridge ? 0.10 : 0.0);
  }
  if (isBridge && partId > 1.5 && partId < 2.5) {
    if (bridgeNS) { lp.x *= 0.90; lp.z *= 1.04; } else { lp.x *= 1.04; lp.z *= 0.90; }
    lp.y = mix(0.76, 1.08, lp.y) + (isClosedBridge ? 0.08 : 0.0);
  }
  if (isClosedBridge && partId > 3.5) {
    lp = bridgeNS
      ? vec3(lp.x * 0.62 + 0.32, lp.y * 0.90 + 0.16, lp.z * 0.62)
      : vec3(lp.x * 0.62, lp.y * 0.90 + 0.16, lp.z * 0.62 + 0.32);
  }
  if (isMega && partId > 3.5) {
    lp = vec3(lp.x * 0.55 - 0.12, lp.y * 1.18 + 0.10, lp.z * 0.55 + 0.08);
  }

  float taper = (lp.y > 0.14 && !isBridge && partId < 2.5) ? (isMega ? mix(1.0, 0.58, clamp(lp.y, 0.0, 1.0)) : (r > 0.58 ? mix(1.0, 0.78, clamp(lp.y, 0.0, 1.0)) : 1.0)) : 1.0;
  vec3 worldPos = vec3(
    (gx - uN * 0.5) + lp.x * scaleW * taper,
    baseY + lp.y * height,
    (gz - uN * 0.5) + lp.z * scaleW * taper
  );
  if (isDamagedBridge) {
    worldPos += vec3(sin(uTime * 16.0 + tileId) * 0.03, 0.0, cos(uTime * 14.0 + tileId) * 0.03);
  }
  gl_Position = uViewProj * vec4(worldPos, 1.0);
  vLightPos = uLightViewProj * vec4(worldPos, 1.0);

  vec3 baseCol;
  float lumType = 0.0;
  if (uLens == 1) {
    if (isMega) { baseCol = vec3(0.84, 0.66, 1.0); lumType = 3.0; }
    else if (isClosedBridge) baseCol = vec3(0.36, 0.96, 0.92);
    else if (isDamagedBridge) baseCol = vec3(0.98, 0.48, 0.34);
    else if (isCorridor) baseCol = vec3(0.95, 0.78, 0.42);
    else baseCol = vec3(0.36, 0.44, 0.54);
  } else if (uLens == 5) {
    vec3 wRoof = vec3(0.24, 0.42, 0.72);
    vec3 eRoof = vec3(0.82, 0.36, 0.26);
    baseCol = mix(wRoof, eRoof, clamp(dialect * 0.5 + 0.5, 0.0, 1.0));
    if (abs(tileRumor) > 0.08) {
      vec3 rc = tileRumor >= 0.0 ? vec3(1.0, 0.85, 0.35) : vec3(0.40, 0.90, 1.0);
      baseCol = mix(baseCol, rc, clamp(abs(tileRumor), 0.0, 0.85));
      lumType = 1.0;
    }
  } else if (partId < 0.5) {
    baseCol = isDamagedBridge ? vec3(0.28, 0.30, 0.34) : vec3(0.36, 0.35, 0.34);
  } else if (partId > 2.5 && partId < 3.5) {
    vec3 slateBlue = vec3(0.22, 0.30, 0.46);
    vec3 terracotta = vec3(0.72, 0.34, 0.24);
    vec3 mossVault = vec3(0.38, 0.42, 0.38);
    if (isMega) {
      float pulse = 0.5 + 0.5 * sin(uTime * 2.0 + tileId * 0.3);
      baseCol = mix(vec3(0.44, 0.36, 0.62), vec3(0.78, 0.64, 0.42), 0.30 * pulse);
      lumType = 3.0;
    } else if (dialect > 0.14) {
      baseCol = mix(mossVault, terracotta, clamp((dialect - 0.10) * 1.4, 0.25, 1.0));
    } else if (dialect < -0.14) {
      baseCol = mix(mossVault, slateBlue, clamp((-dialect - 0.10) * 1.4, 0.25, 1.0));
    } else {
      baseCol = mossVault;
    }
    if (isGranary) {
      baseCol = mix(baseCol, vec3(0.78, 0.63, 0.28), 0.54);
    }
    if (isOopart) {
      baseCol = mix(baseCol, vec3(0.90, 0.85, 0.66), 0.42);
      lumType = 3.0;
    }
  } else if (partId > 1.5 && partId < 2.5) {
    baseCol = isBridge ? (isClosedBridge ? vec3(0.70, 0.73, 0.74) : vec3(0.44, 0.47, 0.52)) : vec3(0.72, 0.68, 0.62);
  } else if (partId > 3.5) {
    baseCol = (isClosedBridge || isMega || isOopart) ? vec3(1.0, 0.84, 0.50) : vec3(0.34, 0.30, 0.30);
    if (isClosedBridge || isMega || isOopart) lumType = 3.0;
  } else {
    if (isClosedBridge) {
      baseCol = vec3(0.68, 0.71, 0.72);
    } else if (isDamagedBridge) {
      baseCol = vec3(0.45, 0.48, 0.53);
    } else if (isMega) {
      baseCol = vec3(0.74, 0.70, 0.82);
      lumType = 3.0;
    } else if (gScar < -0.10) {
      baseCol = vec3(0.56, 0.50, 0.66);
      lumType = 2.0;
    } else {
      float hue = (32.0 + dialect * -18.0 + c * 18.0) / 360.0;
      float sat = clamp(0.14 + abs(dialect) * 0.16, 0.10, 0.34);
      float lum = clamp(0.62 + p * 0.14 - b * 0.10, 0.42, 0.80);
      baseCol = hsl2rgb(fract(hue + 1.0), sat, lum);
      if (r > 0.56) lumType = 2.0;
      else if (m > 0.44 || v > 0.46) lumType = 1.0;
    }
  }
  if (uLens == 0 && isOopart && partId >= 0.5 && partId <= 2.5) {
    baseCol = mix(baseCol, vec3(0.88, 0.84, 0.68), 0.28);
  }
  baseCol *= mix(vec3(1.0), vec3(0.84, 0.80, 0.76), patina * 0.45);
  if (uLens == 0) baseCol *= mix(uSunColor, vec3(0.56, 0.64, 0.84), uNightMix * 0.62);

  float camDist = length(worldPos - uCamPos);
  float baseFog = clamp((camDist - 125.0) / 205.0, 0.0, 0.58);
  float wxFog = clamp((camDist - 55.0) / 145.0, 0.0, 0.72) * uFogDensity;
  vFog = clamp(max(baseFog, wxFog), 0.0, 0.78);
  vColor = baseCol;
  vNorm = normalize(ln);
  vVertFrac = lp.y;
  vPart = partId;
  vLumType = lumType;
  vHeight = height;
  vSeed = fract(sin(tileId * 12.9898) * 43758.5453);
  vDialect = dialect;
  vOccHeat = occHeat;
  vPatina = patina;
}
`;

export const STRUCT_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vColor;
in vec3 vNorm;
in vec4 vLightPos;
in float vVertFrac;
in float vPart;
in float vFog;
in float vLumType;
in float vHeight;
in float vSeed;
in float vDialect;
in float vOccHeat;
in float vPatina;

uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform sampler2D uShadowMap;
uniform float uShadowStrength;
uniform float uNightMix;
uniform float uTime;
uniform int uLens;
uniform float uSnowMix;
uniform float uRainMix;

out vec4 outColor;

float sampleShadowPCF(vec4 lp, float ndl) {
  if (uShadowStrength <= 0.001) return 1.0;
  vec3 proj = (lp.xyz / max(0.0001, lp.w)) * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0 || proj.z < 0.0) return 1.0;
  float bias = max(0.0022, 0.0046 * (1.0 - ndl));
  vec2 texel = vec2(1.0 / 1024.0);
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
      lit += (proj.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return mix(1.0, lit / 9.0, clamp(uShadowStrength, 0.0, 0.62));
}

void main() {
  float ndl = max(0.0, dot(vNorm, uSunDir));
  float shadow = (uLens == 0) ? sampleShadowPCF(vLightPos, ndl) : 1.0;
  vec3 col = vColor;

  if (vPart > 2.5 && vPart < 3.5) {
    float rib = 0.90 + 0.10 * sin(vVertFrac * 55.0 + vSeed * 12.0);
    col *= rib * (0.58 + 0.50 * ndl * shadow);
    if (uLens == 0 && uSnowMix > 0.02 && vNorm.y > 0.25) {
      col = mix(col, vec3(0.88, 0.92, 0.98) * (0.65 + 0.35 * ndl * shadow), clamp(uSnowMix * 0.72 * vNorm.y, 0.0, 0.80));
    }
    if (uLens == 0 && uRainMix > 0.02) {
      col *= (1.0 - 0.16 * uRainMix);
    }
  } else if (vPart > 3.5 && vLumType > 2.5) {
    float pulse = 0.82 + 0.18 * sin(uTime * 3.1 + vSeed * 6.28);
    col = mix(col, vec3(1.0, 0.84, 0.45), 0.72) * (0.85 + 0.65 * uNightMix) * pulse;
  } else if (vNorm.y > 0.5) {
    col *= (0.76 + 0.34 * ndl * shadow);
    if (uLens == 0 && uSnowMix > 0.02) {
      col = mix(col, vec3(0.86, 0.90, 0.96), clamp(uSnowMix * 0.55, 0.0, 0.62));
    }
  } else {
    float contactAO = mix(0.58, 1.04, clamp(vVertFrac, 0.0, 1.0));
    col *= (0.44 + 0.60 * ndl * shadow) * contactAO;

    if (uLens == 0 && vPart > 0.5 && vPart < 1.5 && vHeight > 0.95) {
      float nFloors = clamp(vHeight * 1.45, 2.0, 12.0);
      float fl = floor(clamp(vVertFrac, 0.0, 0.99) * nFloors);
      float band = fract(clamp(vVertFrac, 0.0, 0.99) * nFloors);
      col *= (band < 0.18) ? 0.88 : 1.0;
      if (vLumType > 0.5 && band > 0.38 && band < 0.68 && vVertFrac > 0.18 && vVertFrac < 0.78) {
        float winLit = step(0.42 - 0.18 * vOccHeat, fract(vSeed * 19.7 + fl * 0.37));
        float glow = (0.14 + 0.82 * uNightMix * (0.7 + 0.5 * vOccHeat)) * winLit;
        vec3 glowCol = (vLumType > 1.5) ? vec3(0.78, 0.64, 1.0) : vec3(1.0, 0.78, 0.40);
        col = mix(col, glowCol, clamp(glow, 0.0, 0.92));
      }
    }
  }
  col = mix(col, uFogColor, vFog);
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 4: Compact Living Woodland Trees (tree_compact stride 8) --- */
export const TREE_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in float aPart;   // 0=trunk, 1=canopy
layout(location = 3) in vec4 aTreeA;   // gx, gz, baseY, density
layout(location = 4) in vec4 aTreeB;   // dialect, seedHash, scarFade, snowMix

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform vec3 uCamPos;
uniform float uN;
uniform float uSliceMax;
uniform int uLens;
uniform float uTime;
uniform vec3 uSunColor;
uniform float uNightMix;
uniform float uFogDensity;
uniform float uWindStrength;
uniform float uSnowMix;

out vec3 vColor;
out vec3 vNorm;
out vec4 vLightPos;
out float vFog;
out float vPart;
out float vSnow;

void main() {
  float gx = aTreeA.x;
  float gz = aTreeA.y;
  float baseY = aTreeA.z;
  float density = aTreeA.w;
  float dialect = aTreeB.x;
  float seedHash = aTreeB.y;
  float scarFade = aTreeB.z;
  float snow = max(aTreeB.w, uSnowMix);

  if (density < 0.25 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float scale = 0.72 + density * 0.85 + seedHash * 0.28;
  float ox = (fract(seedHash * 13.7) - 0.5) * 0.34;
  float oz = (fract(seedHash * 29.3) - 0.5) * 0.34;
  float sway = (aPart > 0.5) ? sin(uTime * (1.2 + uWindStrength * 2.2) + seedHash * 12.0 + gx * 0.22) * (0.045 + uWindStrength * 0.09) * max(0.0, aPos.y - 0.25) : 0.0;

  vec3 wp = vec3(
    (gx - uN * 0.5) + ox + aPos.x * scale + sway,
    baseY + aPos.y * scale * (0.85 + density * 0.35),
    (gz - uN * 0.5) + oz + aPos.z * scale + sway * 0.4
  );
  gl_Position = uViewProj * vec4(wp, 1.0);
  vLightPos = uLightViewProj * vec4(wp, 1.0);

  vec3 col;
  if (aPart < 0.5) {
    col = vec3(0.28, 0.21, 0.16);
  } else {
    vec3 westPine = vec3(0.16, 0.34, 0.26);
    vec3 eastCedar = vec3(0.24, 0.40, 0.22);
    col = mix(westPine, eastCedar, clamp(dialect * 0.5 + 0.5, 0.0, 1.0));
    col *= (0.82 + 0.28 * seedHash) * scarFade;
    if (uLens != 0) col = mix(col, vec3(0.20, 0.24, 0.28), 0.72);
    else col *= mix(uSunColor, vec3(0.48, 0.58, 0.76), uNightMix * 0.65);
  }

  float camDist = length(wp - uCamPos);
  float baseFog = clamp((camDist - 125.0) / 205.0, 0.0, 0.58);
  float wxFog = clamp((camDist - 55.0) / 145.0, 0.0, 0.72) * uFogDensity;
  vFog = clamp(max(baseFog, wxFog), 0.0, 0.78);
  vColor = col;
  vNorm = normalize(aNorm);
  vPart = aPart;
  vSnow = snow;
}
`;

export const TREE_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vColor;
in vec3 vNorm;
in vec4 vLightPos;
in float vFog;
in float vPart;
in float vSnow;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform sampler2D uShadowMap;
uniform float uShadowStrength;
uniform int uLens;
out vec4 outColor;

float sampleShadowPCF(vec4 lp, float ndl) {
  if (uShadowStrength <= 0.001) return 1.0;
  vec3 proj = (lp.xyz / max(0.0001, lp.w)) * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0 || proj.z < 0.0) return 1.0;
  float bias = max(0.0022, 0.0046 * (1.0 - ndl));
  vec2 texel = vec2(1.0 / 1024.0);
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
      lit += (proj.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return mix(1.0, lit / 9.0, clamp(uShadowStrength, 0.0, 0.55));
}

void main() {
  float ndl = max(0.0, dot(vNorm, uSunDir));
  float shadow = (uLens == 0) ? sampleShadowPCF(vLightPos, ndl) : 1.0;
  vec3 col = vColor * (0.50 + 0.52 * ndl * shadow);
  if (uLens == 0 && vPart > 0.5 && vSnow > 0.04 && vNorm.y > 0.12) {
    col = mix(col, vec3(0.86, 0.91, 0.97) * (0.68 + 0.32 * ndl * shadow), clamp(vSnow * 0.68 * vNorm.y, 0.0, 0.75));
  }
  col = mix(col, uFogColor, vFog);
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 5: 3D Instanced Cloaked Miniature Citizens (Per-State Kinetic Animations) --- */
export const AGENT_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aAgentA; // fx, fy, gScar, stRaw
layout(location = 3) in vec4 aAgentB; // worldY, dialect, rumorSigned, walkPhase

uniform mat4 uViewProj;
uniform float uN;
uniform float uSliceMax;
uniform int uLens;
uniform float uNightMix;
uniform float uTime;

out vec3 vColor;
out vec3 vNorm;
out float vGlow;

void main() {
  float gx = aAgentA.x, gz = aAgentA.y, gScar = aAgentA.z, stRaw = aAgentA.w;
  if (gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  bool isFocused = stRaw >= 9.5;
  float st = isFocused ? (stRaw - 10.0) : stRaw;
  bool isBuilding = st > 0.5 && st < 1.5;
  bool isHesitate = st > 1.5 && st < 2.5;
  bool isFleeing = st > 2.5 && st < 3.5;
  bool isResting = st > 3.5;
  float worldY = aAgentB.x;
  float dialect = aAgentB.y;
  float rumor = aAgentB.z;
  float walkPhase = aAgentB.w;
  float phaseSeed = gx * 0.37 + gz * 0.23;

  float sc = isFocused ? 1.55 : (isResting ? 0.88 : 1.0);
  vec3 lp = aPos * sc;
  float bob = 0.0;
  float extraGlow = 0.0;
  vec3 stateTint = vec3(1.0);

  if (isResting) {
    float breath = 1.0 + 0.06 * sin(uTime * 2.2 + phaseSeed);
    lp.y *= 0.72 * breath;
    bob = -0.05;
    extraGlow = 0.12;
  } else if (isBuilding) {
    float hammer = abs(sin(uTime * 9.5 + phaseSeed));
    lp.x += lp.y * 0.28 * sin(uTime * 9.5 + phaseSeed);
    bob = hammer * 0.07;
    stateTint = vec3(1.08, 0.96, 0.82);
    extraGlow = 0.18 * hammer;
  } else if (isFleeing) {
    float stride = abs(sin(walkPhase * 6.28318 + uTime * 7.0));
    lp.z += lp.y * 0.32;
    lp.x += sin(uTime * 14.0 + phaseSeed) * 0.04;
    bob = stride * 0.18;
    stateTint = vec3(1.12, 0.76, 0.72);
    extraGlow = 0.22;
  } else if (isHesitate) {
    lp.x += sin(uTime * 16.0 + phaseSeed) * 0.035;
    bob = 0.02;
    stateTint = vec3(0.92, 0.90, 1.06);
  } else {
    float sway = sin(walkPhase * 6.28318) * 0.14;
    lp.x += lp.y * sway;
    bob = abs(sin(walkPhase * 3.14159)) * 0.14;
  }

  vec3 wp = vec3(
    (gx - uN * 0.5) + lp.x,
    worldY + lp.y + bob,
    (gz - uN * 0.5) + lp.z
  );
  gl_Position = uViewProj * vec4(wp, 1.0);
  vNorm = aNorm;
  vGlow = extraGlow;

  if (isFocused) {
    vColor = vec3(1.0, 0.86, 0.34);
    vGlow = 0.85;
  } else if (uLens == 5 && abs(rumor) > 0.10) {
    vColor = rumor >= 0.0 ? vec3(1.0, 0.86, 0.30) : vec3(0.42, 0.94, 1.0);
    vGlow = 0.92;
  } else {
    vec3 wCloak = vec3(0.38, 0.58, 0.84);
    vec3 eCloak = vec3(0.88, 0.48, 0.36);
    vColor = mix(wCloak, eCloak, clamp(dialect * 0.5 + 0.5, 0.0, 1.0));
    if (gScar < -0.10) vColor = mix(vColor, vec3(0.76, 0.60, 0.98), 0.45);
    vColor *= stateTint;
    if (uNightMix > 0.35) vGlow = max(vGlow, (isResting ? 0.42 : 0.24) * uNightMix);
  }
}
`;

export const AGENT_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vColor;
in vec3 vNorm;
in float vGlow;
uniform vec3 uSunDir;
out vec4 outColor;
void main() {
  float ndl = max(0.0, dot(normalize(vNorm), uSunDir));
  vec3 col = vColor * (0.55 + 0.52 * ndl) + vec3(1.0, 0.80, 0.42) * vGlow * 0.55;
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 6: Atmospheric & Weather Particles (Smoke, Hearth Sparks, Embers, Rain/Snow) --- */
export const PARTICLE_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aPPosSize;
layout(location = 1) in vec4 aPCol;
uniform mat4 uViewProj;
uniform float uPointScale;
out vec4 vCol;
void main() {
  if (aPCol.a <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  gl_Position = uViewProj * vec4(aPPosSize.xyz, 1.0);
  gl_PointSize = clamp(aPPosSize.w * uPointScale, 2.0, 24.0);
  vCol = aPCol;
}
`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
precision highp int;
in vec4 vCol;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = dot(c, c);
  if (d > 0.25) discard;
  float soft = smoothstep(0.25, 0.02, d);
  outColor = vec4(vCol.rgb, vCol.a * soft);
}
`;

/* --- Pass 0.5: Directional Depth-Only Shadow Map Shaders (1024x1024 PCF) --- */
export const SHADOW_DEPTH_STRUCT_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aPart;
layout(location = 3) in vec4 aGeo;
layout(location = 4) in vec4 aStructA;
layout(location = 5) in vec4 aStructB;
layout(location = 6) in vec4 aStructC;
layout(location = 7) in vec4 aStructD;

uniform mat4 uLightViewProj;
uniform float uN;
uniform float uSliceMax;

void main() {
  float gx = aGeo.x;
  float gz = aGeo.y;
  float elev = aGeo.z;
  float water = aGeo.w;
  float strata = aStructA.x;
  float mass = aStructA.y;
  float v = aStructA.z;
  float m = aStructB.x;
  float r = aStructB.y;
  float c = aStructB.z;
  float bonds = aStructC.y;
  float bondMask = aStructC.z;
  float topoCode = aStructC.w;
  float dialect = aStructD.x;

  if (mass <= 0.001 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  bool isBridge = topoCode > 0.5 && topoCode < 1.5;
  bool isClosedBridge = isBridge && topoCode < 1.12;
  bool isDamagedBridge = isBridge && topoCode >= 1.12;
  bool isCorridor = topoCode > 1.5 && topoCode < 2.5;
  bool isMega = topoCode > 2.5;
  float partId = aPart.x;

  if (isBridge && partId > 2.5 && partId < 3.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (isDamagedBridge && partId > 3.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (!isMega && !isBridge && partId > 3.5 && m < 0.44) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float strataLift = (water <= 0.68) ? min(1.8, strata * 0.55) : 0.0;
  float baseY = elev * 5.2 + strataLift + (isClosedBridge ? 0.62 : (isDamagedBridge ? 0.44 : 0.0));
  float scaleW = isBridge ? 1.0 : (isMega ? 0.92 : (isCorridor ? 0.84 : (0.64 + (1.0 - v * 0.22) * 0.24 + c * 0.10)));
  float supportBoost = 1.0 + min(0.45, bonds * 0.14);
  float massScale = min(1.5, 0.50 + mass * 0.88);
  float megaBoost = isMega ? 2.15 : (isCorridor ? 0.78 : 1.0);
  float height = isBridge ? (isClosedBridge ? 0.50 : 0.38) : ((0.85 + pow(v, 1.25) * 4.2 * supportBoost * megaBoost) * massScale);

  vec3 lp = aPos;
  int bm = int(bondMask + 0.5);
  bool bridgeNS = (((bm & 4) != 0) || ((bm & 8) != 0)) && (((bm & 1) == 0) && ((bm & 2) == 0));
  bool nsAxis = (bondMask > 3.5 && bondMask < 12.5 && abs(bondMask - 4.0) < 0.5) || (abs(bondMask - 8.0) < 0.5) || (abs(bondMask - 12.0) < 0.5);
  if (nsAxis && (partId > 2.5 && partId < 3.5)) {
    lp = vec3(lp.z, lp.y, -lp.x);
  }
  if (partId > 2.5 && partId < 3.5) {
    if (isMega) {
      if (lp.y > 1.0) { lp.x *= 0.08; lp.z *= 0.08; lp.y = 1.48; }
    } else if (dialect < -0.14) {
      if (lp.y > 1.0) { lp.x *= 0.28; lp.y = 1.18; }
    } else if (dialect <= 0.14) {
      if (lp.y > 1.0) { lp.y = 1.02; }
    } else {
      if (lp.y > 1.0) { lp.y = 1.28; }
    }
  }
  if (isBridge && partId < 0.5) {
    lp.x *= 0.44; lp.z *= 0.44;
    if (lp.y < 0.0) lp.y = -2.6;
  }
  if (isBridge && partId > 0.5 && partId < 1.5) {
    if (bridgeNS) { lp.x *= 0.84; lp.z *= 1.06; } else { lp.x *= 1.06; lp.z *= 0.84; }
    lp.y = mix(0.28, 0.86, lp.y) + (isClosedBridge ? 0.10 : 0.0);
  }
  if (isBridge && partId > 1.5 && partId < 2.5) {
    if (bridgeNS) { lp.x *= 0.90; lp.z *= 1.04; } else { lp.x *= 1.04; lp.z *= 0.90; }
    lp.y = mix(0.76, 1.08, lp.y) + (isClosedBridge ? 0.08 : 0.0);
  }
  if (isClosedBridge && partId > 3.5) {
    lp = bridgeNS
      ? vec3(lp.x * 0.62 + 0.32, lp.y * 0.90 + 0.16, lp.z * 0.62)
      : vec3(lp.x * 0.62, lp.y * 0.90 + 0.16, lp.z * 0.62 + 0.32);
  }
  if (isMega && partId > 3.5) {
    lp = vec3(lp.x * 0.55 - 0.12, lp.y * 1.18 + 0.10, lp.z * 0.55 + 0.08);
  }
  float taper = (lp.y > 0.14 && !isBridge && partId < 2.5) ? (isMega ? mix(1.0, 0.58, clamp(lp.y, 0.0, 1.0)) : (r > 0.58 ? mix(1.0, 0.78, clamp(lp.y, 0.0, 1.0)) : 1.0)) : 1.0;
  vec3 worldPos = vec3(
    (gx - uN * 0.5) + lp.x * scaleW * taper,
    baseY + lp.y * height,
    (gz - uN * 0.5) + lp.z * scaleW * taper
  );
  gl_Position = uLightViewProj * vec4(worldPos, 1.0);
}
`;

export const SHADOW_DEPTH_TREE_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in float aPart;
layout(location = 3) in vec4 aTreeA;
layout(location = 4) in vec4 aTreeB;

uniform mat4 uLightViewProj;
uniform float uN;
uniform float uSliceMax;
uniform float uTime;
uniform float uWindStrength;

void main() {
  float gx = aTreeA.x;
  float gz = aTreeA.y;
  float baseY = aTreeA.z;
  float density = aTreeA.w;
  float seedHash = aTreeB.y;
  if (density < 0.25 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float scale = 0.72 + density * 0.85 + seedHash * 0.28;
  float ox = (fract(seedHash * 13.7) - 0.5) * 0.34;
  float oz = (fract(seedHash * 29.3) - 0.5) * 0.34;
  float sway = (aPart > 0.5) ? sin(uTime * (1.2 + uWindStrength * 2.2) + seedHash * 12.0 + gx * 0.22) * (0.045 + uWindStrength * 0.09) * max(0.0, aPos.y - 0.25) : 0.0;
  vec3 wp = vec3(
    (gx - uN * 0.5) + ox + aPos.x * scale + sway,
    baseY + aPos.y * scale * (0.85 + density * 0.35),
    (gz - uN * 0.5) + oz + aPos.z * scale + sway * 0.4
  );
  gl_Position = uLightViewProj * vec4(wp, 1.0);
}
`;

export const SHADOW_DEPTH_FS = `#version 300 es
precision highp float;
precision highp int;
void main() {}
`;
