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

export function createTerrainGridIndices(n) {
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let p = 0;
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const i00 = z * n + x;
      const i10 = i00 + 1;
      const i01 = (z + 1) * n + x;
      const i11 = i01 + 1;
      if (((x + z) & 1) === 0) {
        idx[p++] = i00; idx[p++] = i01; idx[p++] = i11;
        idx[p++] = i00; idx[p++] = i11; idx[p++] = i10;
      } else {
        idx[p++] = i00; idx[p++] = i01; idx[p++] = i10;
        idx[p++] = i10; idx[p++] = i01; idx[p++] = i11;
      }
    }
  }
  return idx;
}

export function createArchitecturalMesh() {
  const v = [];
  pushBox(v, -0.50, -0.68, -0.50, 0.50, 0.14, 0.50, [0.0, 0.0], true);
  pushBox(v, -0.45, 0.14, -0.45, 0.45, 0.82, 0.45, [1.0, 0.0], true);
  pushBox(v, -0.49, 0.80, -0.49, 0.49, 0.88, 0.49, [2.0, 0.0], false);
  pushRoofPyramid(v, 0.51, 0.51, 0.87, 1.24, 0.44, [3.0, 1.0]);
  pushBox(v, 0.12, 0.86, -0.20, 0.26, 1.34, -0.06, [4.0, 0.0], true);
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

/* --- Pass 1: Continuous Heightmap Terrain, Slopes, Curved Cobblestone Alleys, Weather & Night Hearths --- */
export const TERRAIN_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aGeoYNorm;   // bedY, nx, ny, nz
layout(location = 1) in vec2 aWaterInfo;  // waterY, waterDepth
layout(location = 2) in vec4 aTileA;      // elev, water, fert, trail
layout(location = 3) in vec4 aTileB;      // scar, strata, kScent, kFear
layout(location = 4) in vec4 aStructC;    // gScar, bonds, bondMask, topoCode
layout(location = 5) in vec4 aStructD;    // dialect, tileRumor, occHeat, patina

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform vec3 uCamPos;
uniform float uN;
uniform int uLens;
uniform float uFogDensity;

out vec3 vLensCol;
out vec3 vNorm;
out vec3 vWorldPos;
out vec4 vLightPos;
out vec4 vEnvA;    // water, fert, trail, scar
out vec4 vEnvB;    // strata, isCourtyard, occHeat, fog
out vec2 vGridPos;

void main() {
  int nInt = int(uN + 0.5);
  float gx = float(gl_VertexID % nInt);
  float gz = float(gl_VertexID / nInt);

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

  vec3 worldPos = vec3(gx - uN * 0.5, aGeoYNorm.x, gz - uN * 0.5);
  gl_Position = uViewProj * vec4(worldPos, 1.0);
  vLightPos = uLightViewProj * vec4(worldPos, 1.0);

  vec3 lensCol = vec3(0.11, 0.14, 0.18);
  if (uLens == 1) {
    if (water > 0.68) lensCol = vec3(0.06, 0.16, 0.25);
    else if (isCourtyard) lensCol = vec3(0.24, 0.88, 0.64);
    else if (trail > 0.52) lensCol = vec3(0.32, 0.30, 0.26);
    else lensCol = vec3(0.11, 0.14, 0.18);
  } else if (uLens == 2) {
    lensCol = vec3(
      clamp(0.12 + scar * 0.86 + trail * 0.25, 0.0, 1.0),
      clamp(0.15 + trail * 0.72 - scar * 0.10, 0.0, 1.0),
      clamp(0.19 + water * 0.55 + trail * 0.20, 0.0, 1.0)
    );
  } else if (uLens == 3) {
    lensCol = vec3(
      clamp(0.11 + kFear * 0.88, 0.0, 1.0),
      clamp(0.13 + kScent * 0.78, 0.0, 1.0),
      clamp(0.19 + kScent * 0.42 + kFear * 0.28, 0.0, 1.0)
    );
  } else if (uLens == 4) {
    float s = clamp(strata / 2.2, 0.0, 1.0);
    lensCol = water > 0.68 ? vec3(0.07, 0.14, 0.22) : vec3(0.10 + s * 0.76, 0.12 + s * 0.52, 0.16 + s * 0.80);
  } else if (uLens == 5) {
    if (water > 0.68) lensCol = vec3(0.07, 0.14, 0.22);
    else {
      vec3 westCol = vec3(0.20, 0.33, 0.54);
      vec3 eastCol = vec3(0.60, 0.30, 0.22);
      lensCol = mix(westCol, eastCol, clamp(dialect * 0.5 + 0.5, 0.0, 1.0)) * (isCourtyard ? 1.25 : 0.72);
      float rm = abs(tileRumor);
      vec3 rCol = tileRumor >= 0.0 ? vec3(1.0, 0.82, 0.34) : vec3(0.42, 0.88, 1.0);
      lensCol = mix(lensCol, rCol, clamp(rm * 1.15, 0.0, 0.92));
    }
  }

  float camDist = length(worldPos - uCamPos);
  float baseFog = clamp((camDist - 125.0) / 205.0, 0.0, 0.58);
  float wxFog = clamp((camDist - 55.0) / 145.0, 0.0, 0.72) * uFogDensity;
  float fog = clamp(max(baseFog, wxFog), 0.0, 0.78);

  vLensCol = lensCol;
  vNorm = aGeoYNorm.yzw;
  vWorldPos = worldPos;
  vEnvA = vec4(water, fert, trail, scar);
  vEnvB = vec4(strata, isCourtyard ? 1.0 : 0.0, aStructD.z, fog);
  vGridPos = vec2(gx, gz);
}
`;

export const TERRAIN_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vLensCol;
in vec3 vNorm;
in vec3 vWorldPos;
in vec4 vLightPos;
in vec4 vEnvA;
in vec4 vEnvB;
in vec2 vGridPos;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uSunColor;
uniform sampler2D uShadowMap;
uniform float uShadowStrength;
uniform float uNightMix;
uniform float uTime;
uniform int uLens;
uniform float uSnowMix;
uniform float uRainMix;
uniform float uSliceMax;
out vec4 outColor;

vec3 hsl2rgb(float h, float s, float l) {
  vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (rgb - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}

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
  if (vGridPos.x > uSliceMax - 0.995 || vGridPos.y > uSliceMax - 0.995) discard;

  vec3 N = normalize(vNorm);
  float ndl = max(0.0, dot(N, uSunDir));
  float water = vEnvA.x;
  float fert = vEnvA.y;
  float trail = vEnvA.z;
  float scar = vEnvA.w;
  float strata = vEnvB.x;
  float isCourtyard = vEnvB.y;
  float occHeat = vEnvB.z;
  float fog = vEnvB.w;

  vec3 col;
  if (uLens != 0) {
    col = vLensCol * (0.72 + 0.30 * ndl);
  } else {
    float shadow = sampleShadowPCF(vLightPos, ndl);
    float micro = 0.5 + 0.28 * sin(vGridPos.x * 1.9 + vGridPos.y * 1.3) * cos(vGridPos.x * 1.1 - vGridPos.y * 2.2)
                      + 0.22 * sin(vGridPos.x * 4.7 - vGridPos.y * 3.9);

    float h = (114.0 - scar * 88.0 - trail * 46.0) / 360.0;
    float sat = max(0.08, 0.31 * fert * (1.0 - scar * 0.68) - trail * 0.12);
    float lum = clamp(0.20 + fert * 0.14 + trail * 0.18 - scar * 0.09 + (micro - 0.5) * 0.055, 0.11, 0.55);
    col = hsl2rgb(fract(h + 1.0), sat, lum);
    if (strata > 0.18) {
      col = mix(col, vec3(0.35, 0.29, 0.37), clamp((strata - 0.18) * 0.30, 0.0, 0.52));
    }

    float slopeRock = smoothstep(0.88, 0.62, N.y);
    if (slopeRock > 0.005) {
      vec3 cliffCol = vec3(0.41, 0.39, 0.36) * (0.90 + 0.16 * micro);
      col = mix(col, cliffCol, slopeRock * 0.85);
    }

    float dryMask = 1.0 - smoothstep(0.58, 0.68, water);
    float alleyMix = smoothstep(0.26, 0.62, trail) * dryMask;
    if (alleyMix > 0.005) {
      float cobPat = sin(vGridPos.x * 11.0 + floor(vGridPos.y * 5.5) * 1.7) * cos(vGridPos.y * 11.0);
      vec3 cobCol = vec3(0.47, 0.43, 0.38) * (0.90 + 0.10 * cobPat);
      col = mix(col, cobCol, alleyMix * 0.62);
    }

    float plazaMix = smoothstep(0.32, 0.72, isCourtyard) * dryMask;
    if (plazaMix > 0.005) {
      float gPatch = 0.5 + 0.5 * sin(vGridPos.x * 5.2 + vGridPos.y * 4.7);
      vec3 gardenCol = mix(vec3(0.28, 0.45, 0.28), vec3(0.46, 0.46, 0.30), gPatch * 0.60);
      col = mix(col, gardenCol, plazaMix * 0.58);
    }

    float bankMix = smoothstep(0.54, 0.70, water);
    if (bankMix > 0.005) {
      vec3 pebbleCol = vec3(0.44, 0.41, 0.35) * (0.88 + 0.18 * micro);
      col = mix(col, pebbleCol, bankMix * 0.68);
    }
    float bedMix = smoothstep(0.68, 0.92, water);
    if (bedMix > 0.005) {
      vec3 bedCol = vec3(0.10, 0.17, 0.21) * (0.86 + 0.20 * micro);
      col = mix(col, bedCol, bedMix * 0.88);
    }

    col *= mix(uSunColor, vec3(0.55, 0.64, 0.82), uNightMix * 0.60);
    col *= (0.54 + 0.50 * ndl) * mix(0.74, 1.0, shadow);

    if (uRainMix > 0.02) {
      vec3 viewDir = normalize(uCamPos - vWorldPos);
      vec3 halfV = normalize(viewDir + uSunDir);
      float wetSpec = pow(max(0.0, dot(N, halfV)), 20.0) * shadow;
      col *= (1.0 - 0.18 * uRainMix);
      col += vec3(0.32, 0.42, 0.52) * wetSpec * uRainMix * 0.24;
    }
    if (uSnowMix > 0.02 && water < 0.66) {
      float patchN = 0.74 + 0.26 * sin(vGridPos.x * 0.45 + vGridPos.y * 0.38);
      float snowW = clamp(uSnowMix * 0.66 * patchN * smoothstep(0.55, 0.92, N.y) * dryMask, 0.0, 0.74);
      col = mix(col, vec3(0.85, 0.90, 0.96) * (0.58 + 0.42 * ndl * shadow), snowW);
    }
    if (plazaMix > 0.05 && uNightMix > 0.18) {
      float flick = 0.82 + 0.18 * sin(uTime * 9.0 + vGridPos.x * 3.1 + vGridPos.y * 2.3);
      float hStr = smoothstep(0.18, 0.78, uNightMix) * (0.42 + 0.58 * occHeat) * flick * plazaMix;
      col += vec3(1.0, 0.58, 0.20) * hStr * 0.62;
    }
  }
  col = mix(col, uFogColor, fog);
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 1b: Continuous Geological Cutaway Strata Skirt & Cross-Section Water --- */
export const SKIRT_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aSkirtA;   // vertFrac (1=top, 0=bottom), strata, water, bedY
layout(location = 3) in vec2 aGridPos;  // gx, gz

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uFogDensity;

out vec3 vNorm;
out vec3 vWorldPos;
out vec4 vSkirtA;
out vec2 vGridPos;
out float vFog;

void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  float camDist = length(aPos - uCamPos);
  float baseFog = clamp((camDist - 125.0) / 205.0, 0.0, 0.58);
  float wxFog = clamp((camDist - 55.0) / 145.0, 0.0, 0.72) * uFogDensity;
  vFog = clamp(max(baseFog, wxFog), 0.0, 0.78);
  vNorm = aNorm;
  vWorldPos = aPos;
  vSkirtA = aSkirtA;
  vGridPos = aGridPos;
}
`;

export const SKIRT_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vNorm;
in vec3 vWorldPos;
in vec4 vSkirtA;
in vec2 vGridPos;
in float vFog;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uNightMix;
uniform float uTime;
uniform int uLens;
out vec4 outColor;

void main() {
  vec3 N = normalize(vNorm);
  if (N.y < -0.5) {
    outColor = vec4(mix(vec3(0.08, 0.09, 0.12), uFogColor, vFog), 1.0);
    return;
  }

  float ndl = max(0.0, dot(N, uSunDir));
  float light = 0.46 + 0.54 * ndl;
  float strata = vSkirtA.y;
  float water = vSkirtA.z;
  float bedY = vSkirtA.w;
  vec3 col;

  if (water > 0.65 && vWorldPos.y > bedY + 0.015) {
    float caust = 0.5 + 0.5 * sin(uTime * 2.1 + vGridPos.x * 1.4 + vGridPos.y * 1.1 + vWorldPos.y * 4.0);
    col = mix(vec3(0.13, 0.38, 0.54), vec3(0.24, 0.56, 0.70), 0.45 + 0.35 * caust);
    if (uLens != 0) col = vec3(0.10, 0.24, 0.36);
  } else {
    float depth = 1.0 - vSkirtA.x;
    float wave = 0.032 * sin(vGridPos.x * 0.28 + vGridPos.y * 0.24 + depth * 11.0);
    float d = clamp(depth + wave, 0.0, 1.0);
    vec3 topsoil = vec3(0.28, 0.32, 0.22);
    vec3 ruinBand = vec3(0.50, 0.38, 0.62);
    vec3 sediment = vec3(0.27, 0.22, 0.19);
    vec3 clayBand = vec3(0.37, 0.26, 0.20);
    vec3 bedrock = vec3(0.10, 0.11, 0.15);
    float ruinT = clamp(strata * 0.24, 0.0, 0.36);

    if (d < 0.06) col = topsoil;
    else if (d < 0.06 + ruinT) col = ruinBand * (0.86 + 0.14 * sin(d * 84.0));
    else if (d < 0.56) col = mix(sediment, clayBand, 0.35 + 0.35 * sin(d * 38.0));
    else col = mix(sediment * 0.70, bedrock, smoothstep(0.56, 0.94, d));

    if (water > 0.65 && d > 0.14 && d < 0.36) {
      float vein = 1.0 - abs(d - 0.25) / 0.11;
      col = mix(col, vec3(0.22, 0.66, 0.88), clamp(vein * 0.80, 0.0, 0.80));
    }
    if (uLens == 4) {
      float s = clamp(strata / 2.2, 0.0, 1.0);
      col = mix(col, vec3(0.18 + s * 0.72, 0.16 + s * 0.48, 0.24 + s * 0.72), 0.42);
    }
  }

  if (uLens == 0) col *= mix(uSunColor, vec3(0.56, 0.64, 0.84), uNightMix * 0.62);
  col = mix(col * light, uFogColor, vFog);
  outColor = vec4(col, 1.0);
}
`;

/* --- Pass 5.5: Translucent Curved River Water Surface (with Fresnel, Foam & Bridge Shadows) --- */
export const WATER_3D_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aGeoYNorm;   // bedY, nx, ny, nz
layout(location = 1) in vec2 aWaterInfo;  // waterY, waterDepth
layout(location = 2) in vec4 aTileA;      // elev, water, fert, trail

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform vec3 uCamPos;
uniform float uN;
uniform float uTime;
uniform float uFogDensity;
uniform float uRainMix;

out vec3 vWorldPos;
out vec4 vLightPos;
out vec2 vGridPos;
out float vDepth;
out float vWater;
out float vFog;

void main() {
  int nInt = int(uN + 0.5);
  float gx = float(gl_VertexID % nInt);
  float gz = float(gl_VertexID / nInt);

  float depth = aWaterInfo.y;
  float amp = clamp(depth * 3.0, 0.0, 1.0) * (1.0 + uRainMix * 0.45);
  float wave = amp * (0.032 * sin(uTime * 1.9 + gx * 0.62 + gz * 0.44) + 0.018 * cos(uTime * 1.45 - gx * 0.38 + gz * 0.78));
  vec3 worldPos = vec3(gx - uN * 0.5, aWaterInfo.x + wave, gz - uN * 0.5);

  gl_Position = uViewProj * vec4(worldPos, 1.0);
  vLightPos = uLightViewProj * vec4(worldPos, 1.0);

  float camDist = length(worldPos - uCamPos);
  float baseFog = clamp((camDist - 125.0) / 205.0, 0.0, 0.58);
  float wxFog = clamp((camDist - 55.0) / 145.0, 0.0, 0.72) * uFogDensity;
  vFog = clamp(max(baseFog, wxFog), 0.0, 0.78);

  vWorldPos = worldPos;
  vGridPos = vec2(gx, gz);
  vDepth = depth;
  vWater = aTileA.y;
}
`;

export const WATER_3D_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vWorldPos;
in vec4 vLightPos;
in vec2 vGridPos;
in float vDepth;
in float vWater;
in float vFog;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform sampler2D uShadowMap;
uniform float uShadowStrength;
uniform float uNightMix;
uniform float uTime;
uniform int uLens;
uniform float uRainMix;
uniform float uSliceMax;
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
  if (vGridPos.x > uSliceMax - 0.995 || vGridPos.y > uSliceMax - 0.995) discard;
  if (vDepth <= 0.005) discard;

  if (uLens != 0) {
    outColor = vec4(mix(vec3(0.06, 0.15, 0.24), uFogColor, vFog), 0.72 * smoothstep(0.005, 0.08, vDepth));
    return;
  }

  float rAmp = 0.15 + uRainMix * 0.14;
  vec3 rippleN = normalize(vec3(
    rAmp * cos(uTime * 2.1 + vGridPos.x * 1.15 + vGridPos.y * 0.72),
    1.0,
    rAmp * sin(uTime * 1.75 - vGridPos.x * 0.85 + vGridPos.y * 1.35)
  ));
  float ndl = max(0.0, dot(rippleN, uSunDir));
  float shadow = sampleShadowPCF(vLightPos, ndl);

  vec3 shallowCol = vec3(0.16, 0.46, 0.52);
  vec3 deepCol = vec3(0.07, 0.20, 0.32);
  vec3 col = mix(shallowCol, deepCol, smoothstep(0.04, 0.68, vDepth));
  col *= mix(uSunColor, vec3(0.55, 0.66, 0.88), uNightMix * 0.62);
  col *= (0.58 + 0.46 * ndl) * mix(0.68, 1.0, shadow);

  vec3 viewDir = normalize(uCamPos - vWorldPos);
  vec3 halfV = normalize(viewDir + uSunDir);
  float spec = pow(max(0.0, dot(rippleN, halfV)), 48.0) * shadow;
  float fres = pow(1.0 - max(0.0, dot(rippleN, viewDir)), 3.2);
  vec3 reflDir = reflect(-viewDir, rippleN);
  float skyH = clamp(reflDir.y * 0.85 + 0.15, 0.0, 1.0);
  vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(skyH, 0.65));
  col = mix(col, skyRefl, fres * 0.62);
  col += mix(uSunColor, vec3(0.70, 0.82, 1.0), uNightMix) * spec * (0.78 - uRainMix * 0.22);

  float foam = smoothstep(0.18, 0.015, vDepth) * (0.55 + 0.45 * sin(uTime * 2.5 + vGridPos.x * 2.1 + vGridPos.y * 1.6));
  col = mix(col, vec3(0.84, 0.92, 0.97), foam * (0.38 + uRainMix * 0.14));

  float alpha = clamp(mix(0.36, 0.90, smoothstep(0.01, 0.55, vDepth)) + foam * 0.25, 0.0, 0.95) * smoothstep(0.005, 0.045, vDepth);
  col = mix(col, uFogColor, vFog);
  outColor = vec4(col, alpha);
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

/* --- Shared Old-Town Architectural Transform (synced between Pass 3 and Pass 0.5 Shadow Map) --- */
const ARCH_TRANSFORM_GLSL = `
vec3 computeArchWorldPos(
  float partId,
  vec4 aGeo,
  vec4 aStructA,
  vec4 aStructB,
  vec4 aStructC,
  vec4 aStructD,
  float uN,
  inout vec3 lp,
  inout vec3 ln,
  out float outHeight,
  out bool outVisible
) {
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
  float tileId = gz * uN + gx;

  bool isBridge = topoCode > 0.5 && topoCode < 1.5;
  bool isClosedBridge = isBridge && topoCode < 1.12;
  bool isDamagedBridge = isBridge && topoCode >= 1.12;
  bool isCorridor = topoCode > 1.5 && topoCode < 2.5;
  bool isMega = topoCode > 2.5;
  bool isGranary = topoCode > 0.18 && topoCode < 0.40;
  bool isOopart = (topoCode > 0.34 && topoCode < 0.46) || (topoCode > 1.04 && topoCode < 1.12) || (topoCode > 3.15);
  bool isLandmark = isMega || isGranary || isOopart;

  outVisible = true;
  if (isBridge && partId > 2.5 && partId < 3.5) { outVisible = false; outHeight = 1.0; return vec3(0.0); }
  if (isDamagedBridge && partId > 3.5) { outVisible = false; outHeight = 1.0; return vec3(0.0); }
  if (!isMega && !isBridge && !isOopart && partId > 3.5 && m < 0.44) { outVisible = false; outHeight = 1.0; return vec3(0.0); }

  float h1 = fract(sin(tileId * 12.9898) * 43758.5453);
  float h2 = fract(sin(tileId * 78.233 + 19.1) * 43758.5453);

  float strataLift = (water <= 0.68) ? min(1.8, strata * 0.55) : 0.0;
  float archCrown = isClosedBridge ? (smoothstep(0.68, 0.98, water) * 0.22) : 0.0;
  float baseY = elev * 5.2 + strataLift + (isClosedBridge ? (0.58 + archCrown) : (isDamagedBridge ? 0.42 : 0.0));

  float supportBoost = 1.0 + min(0.45, bonds * 0.14);
  float massScale = min(1.5, 0.50 + mass * 0.88);
  float megaBoost = isMega ? 2.15 : (isCorridor ? 0.78 : 1.0);
  float stepH = (!isBridge && !isMega) ? (0.90 + h2 * 0.24) : 1.0;
  float height = isBridge
    ? (isClosedBridge ? 0.50 : 0.38)
    : ((0.82 + pow(v, 1.25) * 4.1 * supportBoost * megaBoost) * massScale * stepH);
  outHeight = height;

  int bm = int(bondMask + 0.5);
  bool bPosX = (bm & 1) != 0;
  bool bNegX = (bm & 2) != 0;
  bool bPosZ = (bm & 4) != 0;
  bool bNegZ = (bm & 8) != 0;
  bool bridgeNS = (bPosZ || bNegZ) && (!bPosX && !bNegX);

  int bx = int(floor(gx / 5.0));
  int bz = int(floor(gz / 5.0));
  bool ewBlock = ((bx + bz) & 1) == 0;
  bool samePosX = int(floor((gx + 1.0) / 5.0)) == bx;
  bool sameNegX = int(floor((gx - 1.0) / 5.0)) == bx;
  bool samePosZ = int(floor((gz + 1.0) / 5.0)) == bz;
  bool sameNegZ = int(floor((gz - 1.0) / 5.0)) == bz;

  bool joinPosX = !isBridge && !isLandmark && bPosX && (isCorridor ? (bPosX && bNegX) : (ewBlock && samePosX));
  bool joinNegX = !isBridge && !isLandmark && bNegX && (isCorridor ? (bPosX && bNegX) : (ewBlock && sameNegX));
  bool joinPosZ = !isBridge && !isLandmark && bPosZ && (isCorridor ? (bPosZ && bNegZ) : (!ewBlock && samePosZ));
  bool joinNegZ = !isBridge && !isLandmark && bNegZ && (isCorridor ? (bPosZ && bNegZ) : (!ewBlock && sameNegZ));
  bool anyJoinX = joinPosX || joinNegX;
  bool anyJoinZ = joinPosZ || joinNegZ;

  float baseW = isBridge ? 1.0
    : (isMega ? 0.86
    : (isOopart ? 0.78
    : (isGranary ? 0.76
    : (isCorridor ? 0.70
    : (0.58 + (1.0 - v * 0.24) * 0.11 + c * 0.05)))));

  bool nsAxis = (!isBridge) && (
    (anyJoinZ && !anyJoinX) ||
    (!(anyJoinX || anyJoinZ) && h1 > 0.5)
  );
  if (nsAxis && partId > 2.5 && partId < 3.5) {
    lp = vec3(lp.z, lp.y, -lp.x);
    ln = vec3(ln.z, ln.y, -ln.x);
  }

  if (partId > 2.5 && partId < 3.5) {
    if (isOopart && !isBridge) {
      if (lp.y > 1.0) { lp.x *= 0.06; lp.z *= 0.06; lp.y = isMega ? 1.62 : 1.50; }
    } else if (isMega) {
      if (lp.y > 1.0) { lp.x *= 0.08; lp.z *= 0.08; lp.y = 1.48; }
    } else if (isGranary) {
      if (lp.y > 1.0) { lp.x *= 0.56; lp.z *= 0.56; lp.y = 1.18; }
    } else if (dialect < -0.14) {
      if (lp.y > 1.0) { lp.x *= 0.30; lp.y = 1.18; }
    } else if (dialect <= 0.14) {
      if (lp.y > 1.0) { lp.y = 1.04; }
    } else {
      if (lp.y > 1.0) { lp.y = 1.28; }
    }
  }

  if (isBridge) {
    if (partId < 0.5) {
      lp.x *= 0.40;
      lp.z *= 0.40;
      if (lp.y < 0.0) lp.y = -2.8;
    } else if (partId > 0.5 && partId < 1.5) {
      float along = bridgeNS ? lp.z : lp.x;
      float archRib = isClosedBridge ? (0.16 * max(0.0, 1.0 - (along / 0.45) * (along / 0.45))) : 0.0;
      if (bridgeNS) { lp.x *= 0.80; lp.z *= 1.18; } else { lp.x *= 1.18; lp.z *= 0.80; }
      float y01 = clamp((lp.y - 0.14) / 0.68, 0.0, 1.0);
      lp.y = mix(0.28 + archRib * 1.45, 0.86 + archRib * 0.45, y01) + (isClosedBridge ? 0.10 : 0.0);
    } else if (partId > 1.5 && partId < 2.5) {
      float along = bridgeNS ? lp.z : lp.x;
      float archRib = isClosedBridge ? (0.16 * max(0.0, 1.0 - (along / 0.49) * (along / 0.49))) : 0.0;
      if (bridgeNS) { lp.x *= 0.86; lp.z *= 1.04; } else { lp.x *= 1.04; lp.z *= 0.86; }
      float y01 = clamp((lp.y - 0.80) / 0.08, 0.0, 1.0);
      lp.y = mix(0.76, 1.08, y01) + (isClosedBridge ? (0.08 + archRib * 0.45) : 0.0);
    } else if (isClosedBridge && partId > 3.5) {
      lp = bridgeNS
        ? vec3(lp.x * 0.62 + 0.30, lp.y * 0.88 + 0.18, lp.z * 0.62)
        : vec3(lp.x * 0.62, lp.y * 0.88 + 0.18, lp.z * 0.62 + 0.30);
    }
    return vec3((gx - uN * 0.5) + lp.x, baseY + lp.y * height, (gz - uN * 0.5) + lp.z);
  }

  if (partId > 3.5) {
    if (isOopart) {
      lp = vec3((lp.x - 0.19) * 0.85, lp.y * 1.18 + 0.22, (lp.z + 0.13) * 0.85);
    } else if (isMega) {
      lp = vec3(lp.x * 0.55 - 0.12, lp.y * 1.18 + 0.10, lp.z * 0.55 + 0.08);
    } else {
      lp.x *= baseW;
      lp.z *= baseW;
    }
  } else {
    float joinFac = (partId < 0.5) ? 1.008 : ((partId < 1.5) ? 1.12 : ((partId < 2.5) ? 1.03 : 0.99));
    float sx = (lp.x >= 0.0) ? (joinPosX ? joinFac : baseW) : (joinNegX ? joinFac : baseW);
    float sz = (lp.z >= 0.0) ? (joinPosZ ? joinFac : baseW) : (joinNegZ ? joinFac : baseW);
    float rawTaper = (lp.y > 0.14 && partId < 2.5)
      ? (isMega ? mix(1.0, 0.58, clamp(lp.y, 0.0, 1.0)) : (r > 0.58 ? mix(1.0, 0.80, clamp(lp.y, 0.0, 1.0)) : 1.0))
      : 1.0;
    float tx = (lp.x >= 0.0 ? (joinPosX ? 1.0 : rawTaper) : (joinNegX ? 1.0 : rawTaper));
    float tz = (lp.z >= 0.0 ? (joinPosZ ? 1.0 : rawTaper) : (joinNegZ ? 1.0 : rawTaper));
    lp.x *= sx * tx;
    lp.z *= sz * tz;
    if (partId > 2.5 && partId < 3.5) {
      ln.x /= max(0.35, sx);
      ln.z /= max(0.35, sz);
    }
  }

  if (!anyJoinX && !anyJoinZ && !isLandmark) {
    float ang = (h1 - 0.5) * 0.24;
    float ca = cos(ang);
    float sa = sin(ang);
    lp = vec3(lp.x * ca - lp.z * sa, lp.y, lp.x * sa + lp.z * ca);
    ln = vec3(ln.x * ca - ln.z * sa, ln.y, ln.x * sa + ln.z * ca);
  }

  float ox = (!anyJoinX && !isMega) ? (h1 - 0.5) * 0.13 : 0.0;
  float oz = (!anyJoinZ && !isMega) ? (h2 - 0.5) * 0.13 : 0.0;
  return vec3((gx - uN * 0.5) + ox + lp.x, baseY + lp.y * height, (gz - uN * 0.5) + oz + lp.z);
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

` + ARCH_TRANSFORM_GLSL + `

void main() {
  float gx = aGeo.x;
  float gz = aGeo.y;
  float mass = aStructA.y;
  float v = aStructA.z;
  float p = aStructA.w;
  float m = aStructB.x;
  float r = aStructB.y;
  float c = aStructB.z;
  float b = aStructB.w;
  float gScar = aStructC.x;
  float topoCode = aStructC.w;
  float dialect = aStructD.x;
  float tileRumor = aStructD.y;
  float occHeat = aStructD.z;
  float patina = aStructD.w;
  float tileId = gz * uN + gx;
  float partId = aPart.x;

  if (mass <= 0.001 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 lp = aPos;
  vec3 ln = aNorm;
  float height = 1.0;
  bool archVisible = true;
  vec3 worldPos = computeArchWorldPos(partId, aGeo, aStructA, aStructB, aStructC, aStructD, uN, lp, ln, height, archVisible);
  if (!archVisible) {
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
    else if (isGranary) baseCol = vec3(0.95, 0.78, 0.30);
    else if (isOopart) { baseCol = vec3(1.0, 0.94, 0.68); lumType = 3.0; }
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
    baseCol = isDamagedBridge ? vec3(0.28, 0.30, 0.34) : vec3(0.40, 0.38, 0.36);
  } else if (partId > 2.5 && partId < 3.5) {
    vec3 slateBlue = vec3(0.22, 0.31, 0.48);
    vec3 terracotta = vec3(0.75, 0.34, 0.23);
    vec3 mossVault = vec3(0.39, 0.43, 0.39);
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
      baseCol = mix(baseCol, vec3(0.82, 0.62, 0.24), 0.72);
    }
    if (isOopart) {
      baseCol = mix(baseCol, vec3(0.94, 0.88, 0.66), 0.58);
      lumType = 3.0;
    }
  } else if (partId > 1.5 && partId < 2.5) {
    baseCol = isBridge ? (isClosedBridge ? vec3(0.72, 0.75, 0.76) : vec3(0.44, 0.47, 0.52)) : vec3(0.74, 0.70, 0.63);
  } else if (partId > 3.5) {
    baseCol = (isClosedBridge || isMega || isOopart) ? vec3(1.0, 0.85, 0.50) : vec3(0.36, 0.31, 0.30);
    if (isClosedBridge || isMega || isOopart) lumType = 3.0;
  } else {
    if (isClosedBridge) {
      baseCol = vec3(0.68, 0.71, 0.73);
    } else if (isDamagedBridge) {
      baseCol = vec3(0.45, 0.48, 0.53);
    } else if (isMega) {
      baseCol = vec3(0.74, 0.70, 0.82);
      lumType = 3.0;
    } else if (gScar < -0.10) {
      baseCol = vec3(0.56, 0.50, 0.66);
      lumType = 2.0;
    } else if (isGranary) {
      baseCol = vec3(0.76, 0.68, 0.52);
    } else {
      float hue = (32.0 + dialect * -18.0 + c * 18.0) / 360.0;
      float sat = clamp(0.14 + abs(dialect) * 0.16, 0.10, 0.34);
      float lum = clamp(0.64 + p * 0.14 - b * 0.10, 0.44, 0.82);
      baseCol = hsl2rgb(fract(hue + 1.0), sat, lum);
      if (r > 0.56) lumType = 2.0;
      else if (m > 0.44 || v > 0.46) lumType = 1.0;
    }
  }
  if (uLens == 0 && isOopart && partId >= 0.5 && partId <= 2.5) {
    baseCol = mix(baseCol, vec3(0.92, 0.86, 0.66), 0.36);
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
  vec3 N = normalize(vNorm);
  float ndl = max(0.0, dot(N, uSunDir));
  float shadow = (uLens == 0) ? sampleShadowPCF(vLightPos, ndl) : 1.0;
  vec3 col = vColor;

  if (vPart < 0.5) {
    float ashlar = 0.88 + 0.12 * sin(vVertFrac * 26.0 + vSeed * 11.0);
    float baseAO = mix(0.66, 1.02, clamp((vVertFrac + 0.68) / 0.82, 0.0, 1.0));
    col *= ashlar * baseAO * (0.48 + 0.54 * ndl * shadow);
  } else if (vPart > 2.5 && vPart < 3.5) {
    float rib = 0.89 + 0.11 * sin(vVertFrac * 58.0 + vSeed * 12.0);
    col *= rib * (0.58 + 0.50 * ndl * shadow);
    if (uLens == 0 && uSnowMix > 0.02 && N.y > 0.25) {
      col = mix(col, vec3(0.88, 0.92, 0.98) * (0.65 + 0.35 * ndl * shadow), clamp(uSnowMix * 0.72 * N.y, 0.0, 0.80));
    }
    if (uLens == 0 && uRainMix > 0.02) {
      col *= (1.0 - 0.16 * uRainMix);
    }
  } else if (vPart > 3.5 && vLumType > 2.5) {
    float pulse = 0.82 + 0.18 * sin(uTime * 3.1 + vSeed * 6.28);
    col = mix(col, vec3(1.0, 0.86, 0.48), 0.76) * (0.88 + 0.68 * uNightMix) * pulse;
  } else if (N.y > 0.5) {
    col *= (0.76 + 0.34 * ndl * shadow);
    if (uLens == 0 && uSnowMix > 0.02) {
      col = mix(col, vec3(0.86, 0.90, 0.96), clamp(uSnowMix * 0.55, 0.0, 0.62));
    }
  } else {
    float contactAO = mix(0.56, 1.04, clamp((vVertFrac - 0.14) / 0.68, 0.0, 1.0));
    float plaster = 0.95 + 0.05 * sin(vVertFrac * 18.0 + vSeed * 23.0);
    col *= plaster * (0.46 + 0.58 * ndl * shadow) * contactAO;

    if (uLens == 0 && vPart > 0.5 && vPart < 1.5 && vHeight > 0.95) {
      float nFloors = clamp(vHeight * 1.45, 2.0, 12.0);
      float fl = floor(clamp(vVertFrac, 0.0, 0.99) * nFloors);
      float band = fract(clamp(vVertFrac, 0.0, 0.99) * nFloors);
      col *= (band < 0.18) ? 0.86 : 1.0;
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

` + ARCH_TRANSFORM_GLSL + `

void main() {
  float gx = aGeo.x;
  float gz = aGeo.y;
  float mass = aStructA.y;
  if (mass <= 0.001 || gx >= uSliceMax || gz >= uSliceMax) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 lp = aPos;
  vec3 ln = aNorm;
  float archHeight = 1.0;
  bool archVisible = true;
  vec3 worldPos = computeArchWorldPos(aPart.x, aGeo, aStructA, aStructB, aStructC, aStructD, uN, lp, ln, archHeight, archVisible);
  if (!archVisible) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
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
