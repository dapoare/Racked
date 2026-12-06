/**
 * ForceField: an animated WebGL2 hex lattice that charges under the cursor and
 * sends shockwaves on click. Ported from a canvas UI snippet, trimmed for RACKED:
 * it is always a decorative layer (no html-in-canvas page capture), dark mode only.
 */
import { useEffect, useRef, type CSSProperties } from 'react';

export type ForceFieldShape = 'hexagon' | 'triangle' | 'square';

export interface ForceFieldOptions {
  shape?: ForceFieldShape;
  /** [r, g, b] in 0..1 */
  color?: [number, number, number];
  intensity?: number;
  /** cells across the shorter side (4..80) */
  cellScale?: number;
  /** 0 spreads the field evenly, 1 keeps it to the edges */
  vignette?: number;
  lattice?: number;
  flow?: number;
  flicker?: number;
  edgeGlow?: number;
  charge?: number;
  /** cursor reach in CSS px (40..600) */
  chargeRadius?: number;
  ripple?: number;
  rippleSpeed?: number;
  bloom?: number;
  /** 1 fully there, 0 burnt away */
  reveal?: number;
  speed?: number;
  clickRipples?: boolean;
}

const DEFAULTS: Required<ForceFieldOptions> = {
  shape: 'hexagon', color: [0.15, 0.68, 1], intensity: 0.7, cellScale: 16, vignette: 0.85,
  lattice: 0.4, flow: 0.5, flicker: 0.4, edgeGlow: 0.4, charge: 0.6, chargeRadius: 140,
  ripple: 0.6, rippleSpeed: 1, bloom: 0.5, reveal: 1, speed: 1, clickRipples: true,
};

const MAX_HITS = 10;
const TRAIL = 16;
const TRAIL_LIFE = 1.6;
const SHAPE_INDEX: Record<ForceFieldShape, number> = { hexagon: 0, triangle: 1, square: 2 };

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main () {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FIELD_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outEmission;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uTime;
uniform float uClock;
uniform float uShape;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uCellPx;
uniform float uVignette;
uniform float uLattice;
uniform float uFlow;
uniform float uFlicker;
uniform float uEdgeGlow;
uniform vec3 uMouse;
uniform vec3 uTrail[16];
uniform float uCharge;
uniform float uChargeRadius;
uniform vec2 uHitPos[10];
uniform float uHitTime[10];
uniform float uRipple;
uniform float uRippleDuration;
uniform float uRippleReach;
uniform float uReveal;

vec3 mod289v3(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289v4(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289v4(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v){
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289v3(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float hash21(vec2 p){
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec4 hexCell(vec2 p){
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
  vec2 local = first ? h.xy : h.zw;
  vec2 cell = abs(local);
  float d = max(dot(cell, s * 0.5), cell.x);
  return vec4(d, 0.5, p - local);
}

vec4 triCell(vec2 p){
  vec2 l = vec2(p.x - p.y * 0.57735027, p.y * 1.15470054);
  vec2 id = floor(l);
  vec2 f = l - id;
  float upper = step(1.0, f.x + f.y);
  vec2 w = vec2(f.x + f.y * 0.5, f.y * 0.8660254);
  w = mix(w, vec2(1.5, 0.8660254) - w, upper);
  float d = min(w.y, min(dot(w, vec2(0.8660254, -0.5)), dot(w - vec2(1.0, 0.0), vec2(-0.8660254, -0.5))));
  vec2 c = id + mix(vec2(1.0 / 3.0), vec2(2.0 / 3.0), upper);
  return vec4(0.2886751 - d, 0.2886751, vec2(c.x + c.y * 0.5, c.y * 0.8660254));
}

vec4 squareCell(vec2 p){
  vec2 f = fract(p) - 0.5;
  vec2 a = abs(f);
  return vec4(max(a.x, a.y), 0.5, p - f);
}

vec4 cellInfo(vec2 p){
  if (uShape < 0.5) return hexCell(p);
  if (uShape < 1.5) return triCell(p);
  return squareCell(p);
}

float rimRadius(vec2 px){
  vec2 q = abs(px / uResolution * 2.0 - 1.0);
  q = q * q;
  return sqrt(sqrt(q.x * q.x + q.y * q.y));
}

float vignette(float r){
  float m = smoothstep(0.32, 1.0, r);
  float c = 1.0 - uVignette;
  return mix(c * sqrt(c), 1.0, m * m);
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float minAxis = min(uResolution.x, uResolution.y);

  vec4 info = cellInfo(frag / uCellPx);
  float edgePx = max(info.y - info.x, 0.0) * uCellPx;
  vec2 cellLat = info.zw;
  vec2 centerPx = cellLat * uCellPx;
  float key = hash21(floor(cellLat * 3.0 + 0.5) + 0.37);

  float core = 1.0 - smoothstep(uDpr * 0.45, uDpr * 1.45, edgePx);
  float halo = exp(-edgePx / (uDpr * 4.0));
  float bevel = exp(-edgePx / (uCellPx * 0.16));

  float t = uTime;
  float breathe = snoise(vec3(cellLat * 0.21, t * 0.11)) * 0.07;
  float rimCell = rimRadius(centerPx);
  float mCell = vignette(rimCell + breathe);

  float drift = t * 0.05;
  float n1 = snoise(vec3(cellLat * 0.15 + vec2(drift, drift * 0.6), t * 0.09));
  float n2 = snoise(vec3(cellLat * 0.36 - vec2(drift * 0.7, 0.0) + 11.0, t * 0.16));
  float flowE = smoothstep(0.3, 0.9, (n1 * 0.65 + n2 * 0.35) * 0.5 + 0.5);
  flowE = flowE * flowE * uFlow;

  float front = fract(t / 6.5) * 1.5 - 0.15;
  float pulseD = (rimCell + breathe * 0.5 - front) / 0.045;
  float pulse = exp(-pulseD * pulseD) * (1.0 - smoothstep(0.85, 1.2, front)) * uFlow;

  float slotT = t / 0.9 + key * 13.0;
  float slot = floor(slotT);
  float local = fract(slotT);
  float fire = step(1.0 - 0.07 * uFlicker, hash21(vec2(key * 91.7, slot)));
  float flick = fire * smoothstep(0.0, 0.05, local) * exp(-local * 4.0);

  float lineE = uLattice * mCell * 0.55 + flowE * 1.3 + pulse * 1.0 + flick * 1.6;
  float fillE = flowE * 0.16 + pulse * 0.06 + flick * 0.35;
  float lines = mCell * (core + halo * 0.2) * lineE;
  float fills = mCell * bevel * fillE;

  vec2 bd = min(frag, uResolution - frag) / uDpr;
  float edge = 1.0 - (1.0 - exp(-bd.x / 60.0)) * (1.0 - exp(-bd.y / 60.0));
  edge *= uEdgeGlow * (0.8 + 0.2 * sin(t * 0.9));
  lines += edge * core * 0.35;
  fills += edge * (0.12 + bevel * 0.1);

  float chargeE = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 tp = uTrail[i];
    float age = uClock - tp.z;
    if (age < 0.0 || age > 1.6) continue;
    float d = distance(centerPx, tp.xy) / uChargeRadius;
    chargeE = max(chargeE, exp(-d * d * 2.2) * exp(-age * 2.6));
  }
  float mdc = distance(centerPx, uMouse.xy) / uChargeRadius;
  chargeE = max(chargeE, exp(-mdc * mdc * 2.2) * uMouse.z);
  float md = distance(frag, uMouse.xy) / uChargeRadius;
  float light = exp(-md * md * 1.4) * uMouse.z;
  lines += ((core * 1.5 + halo * 0.4) * chargeE + core * light * 0.45) * uCharge;
  fills += (bevel * chargeE * 0.3 + light * 0.05) * uCharge;

  for (int i = 0; i < 10; i++) {
    float ht = uHitTime[i];
    float age = uClock - ht;
    if (ht < -100.0 || age < 0.0 || age > uRippleDuration) continue;
    float a = age / uRippleDuration;
    float r = uRippleReach * (1.0 - pow(1.0 - a, 2.6));
    float fade = pow(1.0 - a, 1.6);
    float w = uCellPx * 0.8 + 12.0 * uDpr;
    float dc = distance(centerPx, uHitPos[i]);
    float bc = (dc - r) / w;
    float cellRing = exp(-bc * bc) * fade;
    float sparkle = step(dc, r) * exp(-(r - dc) / (uCellPx * 2.5))
      * step(0.7, hash21(vec2(key * 37.0, floor(uClock * 14.0)))) * fade;
    float flare = exp(-pow(dc / (uCellPx * 1.4), 2.0)) * exp(-age * 6.0);
    float dp = distance(frag, uHitPos[i]);
    float bp = (dp - r) / (w * 0.7);
    float wave = exp(-bp * bp);
    lines += ((core + halo * 0.4) * (cellRing * 2.0 + sparkle * 1.4 + flare * 2.0)) * uRipple;
    fills += (bevel * (cellRing * 0.4 + flare * 0.8 + sparkle * 0.35) + wave * fade * 0.3) * uRipple;
  }

  vec2 st = frag / minAxis;
  float revealMask = 1.0;
  float burn = 0.0;
  if (uReveal < 0.999) {
    float n = snoise(vec3(st * 3.5, 3.7)) * 0.5 + 0.5;
    float bw = 0.05;
    float gate = uReveal * (1.0 + bw * 2.0) - bw;
    revealMask = 1.0 - smoothstep(gate - bw, gate, 1.0 - n);
    float lo = smoothstep(gate - bw, gate - bw * 0.2, 1.0 - n);
    float hi = smoothstep(gate - bw * 0.15, gate, 1.0 - n);
    burn = lo * (1.0 - hi) * step(0.001, uReveal);
  }

  float e = (lines + fills) * uIntensity * revealMask;
  vec3 hot = uColor * e + max(e - 0.75, 0.0) * 0.45 * (uColor + 0.5) + (uColor + 0.4) * burn * 2.0;
  vec3 glow = hot / (1.0 + 0.5 * max(max(hot.r, hot.g), hot.b));
  float glowA = clamp(max(max(glow.r, glow.g), glow.b), 0.0, 1.0);
  outColor = vec4(min(glow, vec3(glowA)), glowA);
  outEmission = vec4(hot, 1.0);
}`;

const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform float uThreshold;
void main(){
  vec4 c = texture(uScene, vUv);
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  outColor = vec4(c.rgb * smoothstep(uThreshold, uThreshold + 0.25, lum), 1.0);
}`;

const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform vec2 uTexel;
void main(){
  vec2 o = uTexel;
  vec4 sum = texture(uScene, vUv) * 4.0;
  sum += texture(uScene, vUv - o);
  sum += texture(uScene, vUv + o);
  sum += texture(uScene, vUv + vec2(o.x, -o.y));
  sum += texture(uScene, vUv - vec2(o.x, -o.y));
  outColor = sum * 0.125;
}`;

const KAWASE_UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBase;
uniform vec2 uTexel;
void main(){
  vec2 o = uTexel;
  vec4 sum = texture(uScene, vUv + vec2(-o.x * 2.0, 0.0));
  sum += texture(uScene, vUv + vec2(-o.x, o.y)) * 2.0;
  sum += texture(uScene, vUv + vec2(0.0, o.y * 2.0));
  sum += texture(uScene, vUv + vec2(o.x, o.y)) * 2.0;
  sum += texture(uScene, vUv + vec2(o.x * 2.0, 0.0));
  sum += texture(uScene, vUv + vec2(o.x, -o.y)) * 2.0;
  sum += texture(uScene, vUv + vec2(0.0, -o.y * 2.0));
  sum += texture(uScene, vUv + vec2(-o.x, -o.y)) * 2.0;
  outColor = mix(texture(uBase, vUv), sum / 12.0, 0.62);
}`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
void main(){
  vec4 scene = texture(uScene, vUv);
  vec3 bloom = texture(uBloom, vUv).rgb * uBloomStrength;
  float bMax = max(max(bloom.r, bloom.g), bloom.b);
  float a = max(scene.a, clamp(bMax, 0.0, 1.0));
  outColor = vec4(min(scene.rgb + bloom, vec3(a)), a);
}`;

interface Target { texture: WebGLTexture; emission: WebGLTexture | null; fb: WebGLFramebuffer; width: number; height: number; float: boolean }

export interface ForceFieldInstance { impact: (x: number, y: number) => void; destroy: () => void }

export function createForceField(output: HTMLCanvasElement, options: ForceFieldOptions = {}): ForceFieldInstance | null {
  const cfg = { ...DEFAULTS, ...options };
  const gl = output.getContext('webgl2', { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true });
  if (!gl || gl.isContextLost()) return null;
  const hdr = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

  const compile = (type: number, text: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, text);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error('ForceField shader:', gl.getShaderInfoLog(sh));
    return sh;
  };
  const link = (frag: string) => {
    const shaders = [compile(gl.VERTEX_SHADER, VERT), compile(gl.FRAGMENT_SHADER, frag)];
    const program = gl.createProgram()!;
    shaders.forEach((s) => gl.attachShader(program, s));
    gl.linkProgram(program);
    const u: Record<string, WebGLUniformLocation> = {};
    const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(program, i)!;
      u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name)!;
    }
    return { program, u, shaders };
  };
  const field = link(FIELD_FRAG), bright = link(BRIGHT_FRAG), down = link(KAWASE_DOWN_FRAG), up = link(KAWASE_UP_FRAG), comp = link(COMPOSITE_FRAG);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const makeTexture = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const alloc = (w: number, h: number, float: boolean) => {
    if (float && hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  };
  const makeTarget = (emissive = false, float = false): Target => {
    const texture = makeTexture();
    alloc(2, 2, float);
    let emission: WebGLTexture | null = null;
    if (emissive) { emission = makeTexture(); alloc(2, 2, true); }
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (emission) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, emission, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture, emission, fb, width: 2, height: 2, float };
  };
  const resizeTarget = (t: Target, w: number, h: number) => {
    if (t.width === w && t.height === h) return;
    t.width = w; t.height = h;
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    alloc(w, h, t.float);
    if (t.emission) { gl.bindTexture(gl.TEXTURE_2D, t.emission); alloc(w, h, true); }
  };

  const MIPS = 4;
  const scene = makeTarget(true);
  const brightT = makeTarget(false, true);
  const downs: Target[] = [], ups: Target[] = [];
  for (let i = 0; i < MIPS; i++) { downs.push(makeTarget(false, true)); ups.push(makeTarget(false, true)); }

  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
  const hitPos = new Float32Array(MAX_HITS * 2);
  const hitTime = new Float32Array(MAX_HITS).fill(-999);
  let hitIndex = 0;
  const trail = new Float32Array(TRAIL * 3);
  for (let i = 0; i < TRAIL; i++) trail[i * 3 + 2] = -999;
  let trailIndex = 0;
  let mouseX = -9999, mouseY = -9999, mouseInside = false, mouseFade = 0;
  let lastTrailX = -9999, lastTrailY = -9999, lastTrailTime = -999;
  let dpr = 1;
  let rect = output.getBoundingClientRect();

  const syncSize = () => {
    rect = output.getBoundingClientRect();
    const w0 = Math.max(output.clientWidth, 1), h0 = Math.max(output.clientHeight, 1);
    // capped at 1.5x and ~4 MP: it is a background, it should stay cheap on phones
    dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(4_000_000 / (w0 * h0)));
    const w = Math.max(1, Math.round(w0 * dpr)), h = Math.max(1, Math.round(h0 * dpr));
    if (output.width !== w || output.height !== h) { output.width = w; output.height = h; }
    resizeTarget(scene, w, h);
    let bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    resizeTarget(brightT, bw, bh);
    for (let i = 0; i < MIPS; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); resizeTarget(downs[i], bw, bh); }
    for (let i = MIPS - 1; i >= 0; i--) { const b = i === 0 ? brightT : downs[i - 1]; resizeTarget(ups[i], b.width, b.height); }
  };
  syncSize();

  const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const bind = (unit: number, t: WebGLTexture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const rippleDuration = () => 1.8 / clamp(cfg.rippleSpeed, 0.2, 4);
  let time = 3.7, clock = 10;

  const render = () => {
    const w = output.width, h = output.height;
    const [r, g, b] = cfg.color;
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(field.program);
    const u = field.u;
    gl.uniform2f(u.uResolution, w, h);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uClock, clock);
    gl.uniform1f(u.uShape, SHAPE_INDEX[cfg.shape] ?? 0);
    gl.uniform3f(u.uColor, r, g, b);
    gl.uniform1f(u.uIntensity, clamp(cfg.intensity, 0, 1));
    gl.uniform1f(u.uCellPx, Math.min(w, h) / clamp(cfg.cellScale, 4, 80));
    gl.uniform1f(u.uVignette, clamp(cfg.vignette, 0, 1));
    gl.uniform1f(u.uLattice, clamp(cfg.lattice, 0, 1));
    gl.uniform1f(u.uFlow, clamp(cfg.flow, 0, 1));
    gl.uniform1f(u.uFlicker, clamp(cfg.flicker, 0, 1));
    gl.uniform1f(u.uEdgeGlow, clamp(cfg.edgeGlow, 0, 1));
    gl.uniform3f(u.uMouse, mouseX * dpr, h - mouseY * dpr, mouseFade);
    gl.uniform3fv(u.uTrail, trail);
    gl.uniform1f(u.uCharge, clamp(cfg.charge, 0, 1));
    gl.uniform1f(u.uChargeRadius, clamp(cfg.chargeRadius, 40, 600) * dpr);
    gl.uniform2fv(u.uHitPos, hitPos);
    gl.uniform1fv(u.uHitTime, hitTime);
    gl.uniform1f(u.uRipple, clamp(cfg.ripple, 0, 1));
    gl.uniform1f(u.uRippleDuration, rippleDuration());
    gl.uniform1f(u.uRippleReach, Math.hypot(w, h) * 0.42);
    gl.uniform1f(u.uReveal, clamp(cfg.reveal, 0, 1));
    draw();

    const bloomOn = cfg.bloom > 0.001;
    if (bloomOn) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, brightT.fb);
      gl.viewport(0, 0, brightT.width, brightT.height);
      gl.useProgram(bright.program);
      bind(0, scene.emission!);
      gl.uniform1i(bright.u.uScene, 0);
      gl.uniform1f(bright.u.uThreshold, 0.2);
      draw();
      let src: Target = brightT;
      for (let i = 0; i < MIPS; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, downs[i].fb);
        gl.viewport(0, 0, downs[i].width, downs[i].height);
        gl.useProgram(down.program);
        bind(0, src.texture);
        gl.uniform1i(down.u.uScene, 0);
        gl.uniform2f(down.u.uTexel, 0.5 / src.width, 0.5 / src.height);
        draw();
        src = downs[i];
      }
      for (let i = MIPS - 1; i >= 0; i--) {
        const base = i === 0 ? brightT : downs[i - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, ups[i].fb);
        gl.viewport(0, 0, ups[i].width, ups[i].height);
        gl.useProgram(up.program);
        bind(0, src.texture);
        gl.uniform1i(up.u.uScene, 0);
        bind(1, base.texture);
        gl.uniform1i(up.u.uBase, 1);
        gl.uniform2f(up.u.uTexel, 1 / src.width, 1 / src.height);
        draw();
        src = ups[i];
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(comp.program);
    bind(0, scene.texture);
    gl.uniform1i(comp.u.uScene, 0);
    bind(1, bloomOn ? ups[0].texture : scene.texture);
    gl.uniform1i(comp.u.uBloom, 1);
    gl.uniform1f(comp.u.uBloomStrength, bloomOn ? clamp(cfg.bloom, 0, 1) * 1.6 : 0);
    draw();
  };

  let raf = 0, lastTime = performance.now(), lastDraw = 0, lastInput = -999;
  let destroyed = false, running = false, visible = true;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = motion.matches;

  const frame = (now: number) => {
    if (destroyed) return;
    if (!visible) { running = false; return; }
    const delta = Math.min((now - lastTime) / 1000, 1 / 30);
    lastTime = now;
    clock += delta;
    if (!reduced) time += delta * clamp(cfg.speed, 0, 3);
    const fadeTarget = mouseInside ? 1 : 0;
    mouseFade += (fadeTarget - mouseFade) * (1 - Math.exp(-delta * 8));
    if (Math.abs(fadeTarget - mouseFade) < 0.002) mouseFade = fadeTarget;
    let ripples = false;
    for (let i = 0; i < MAX_HITS; i++) if (hitTime[i] > -900 && clock - hitTime[i] < rippleDuration() + 0.1) { ripples = true; break; }
    const busy = ripples || clock - lastInput < TRAIL_LIFE || mouseFade !== fadeTarget;
    // idle: ~32 fps is plenty for the slow drift; full rate while interacting
    if (busy || reduced || now - lastDraw >= 31) { render(); lastDraw = now; }
    if (reduced && !busy) { running = false; return; }
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (destroyed || running || !visible) return;
    running = true;
    lastTime = performance.now();
    raf = requestAnimationFrame(frame);
  };
  start();

  const spawnHit = (x: number, y: number) => {
    if (reduced) return;
    const i = hitIndex++ % MAX_HITS;
    hitPos[i * 2] = x * dpr;
    hitPos[i * 2 + 1] = output.height - y * dpr;
    hitTime[i] = clock;
    start();
  };
  const local = (e: PointerEvent) => ({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
  const onDown = (e: PointerEvent) => {
    if (!cfg.clickRipples) return;
    const { x, y } = local(e);
    if (inside(x, y)) spawnHit(x, y);
  };
  const onMove = (e: PointerEvent) => {
    const { x, y } = local(e);
    mouseInside = e.pointerType === 'mouse' && inside(x, y);
    if (!inside(x, y)) return;
    mouseX = x; mouseY = y;
    lastInput = clock;
    const moved = Math.hypot(x - lastTrailX, y - lastTrailY);
    if (moved > 14 || (moved > 2 && clock - lastTrailTime > 0.06)) {
      const i = trailIndex++ % TRAIL;
      trail[i * 3] = x * dpr;
      trail[i * 3 + 1] = output.height - y * dpr;
      trail[i * 3 + 2] = clock;
      lastTrailX = x; lastTrailY = y; lastTrailTime = clock;
    }
    start();
  };
  const onLeave = () => { mouseInside = false; start(); };
  const onMotion = () => { reduced = motion.matches; start(); };
  const onVis = () => sync();

  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  motion.addEventListener('change', onMotion);
  const ro = new ResizeObserver(() => { syncSize(); start(); });
  ro.observe(output);
  const onScroll = () => { rect = output.getBoundingClientRect(); };
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });

  let intersecting = true;
  const sync = () => {
    visible = intersecting && document.visibilityState !== 'hidden';
    if (visible) start();
    else if (running) { cancelAnimationFrame(raf); running = false; }
  };
  const io = new IntersectionObserver((entries) => { intersecting = entries[entries.length - 1]?.isIntersecting ?? true; sync(); });
  io.observe(output);
  document.addEventListener('visibilitychange', onVis);

  return {
    impact: spawnHit,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', onScroll, true);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      motion.removeEventListener('change', onMotion);
      for (const t of [scene, brightT, ...downs, ...ups]) {
        gl.deleteTexture(t.texture);
        if (t.emission) gl.deleteTexture(t.emission);
        gl.deleteFramebuffer(t.fb);
      }
      for (const p of [field, bright, down, up, comp]) { gl.deleteProgram(p.program); p.shaders.forEach((s) => gl.deleteShader(s)); }
      gl.deleteBuffer(quad);
    },
  };
}

/** Decorative full-bleed force field layer. Options are read once on mount. */
export default function ForceField({ className, style, ...options }: ForceFieldOptions & { className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const opts = useRef(options);
  useEffect(() => {
    const inst = ref.current ? createForceField(ref.current, opts.current) : null;
    return () => inst?.destroy();
  }, []);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', ...style }}
    />
  );
}
