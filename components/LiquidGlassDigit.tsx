import React, { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { AudioService } from '../audio';

interface LiquidGlassDigitProps {
    text: string;
    imgEl: HTMLImageElement | null;
    imgLoaded: boolean;
    isSpeaking: boolean;
    isPortrait: boolean;
}

// ---------------------------------------------------------------------------
// Exact 1D/2D Squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
// Runs in O(N), producing exact floating-point distances for Minkowski
// rounded typography and artifact-free convex bezel normals.
// ---------------------------------------------------------------------------
const INF = 1e12;

function edt1d(f: Float32Array, d: Float32Array, v: Int32Array, z: Float32Array, n: number) {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
        let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) {
            k--;
            s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        const dx = q - v[k];
        d[q] = dx * dx + f[v[k]];
    }
}

function edt2d(grid: Float32Array, w: number, h: number) {
    const maxDim = Math.max(w, h);
    const f = new Float32Array(maxDim);
    const d = new Float32Array(maxDim);
    const v = new Int32Array(maxDim);
    const z = new Float32Array(maxDim + 1);

    for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
        edt1d(f, d, v, z, h);
        for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) f[x] = grid[row + x];
        edt1d(f, d, v, z, w);
        for (let x = 0; x < w; x++) grid[row + x] = Math.sqrt(d[x]);
    }
}

const SDF_SIZE = 256;
const MAX_SDF_DIST = 36.0;

/**
 * Rasterizes a digit ("1".."12") and applies Minkowski SDF corner rounding so
 * sharp sans-serif corners on Android/Windows become plump Apple SF-Rounded
 * liquid terminals.
 *
 * RGBA8 layout:
 *  - R: rounded signed distance field (0.5 = edge, < 0.5 inside, > 0.5 outside)
 *  - G: smooth bevel gradient X (0.5 + 0.5 * gx, smoothly -> 0 on medial axis)
 *  - B: smooth bevel gradient Y (0.5 + 0.5 * gy, smoothly -> 0 on medial axis)
 *  - A: reserved (255)
 */
function buildGlyphSdfData(text: string): Uint8Array {
    const size = SDF_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Use weight 700 + Minkowski outward rounding so counters inside 6/8/9/0 stay open
    // while every sharp 90-degree corner melts into a true circular liquid arc!
    const isTwoDigits = text.length > 1;
    const fontSize = isTwoDigits ? Math.round(size * 0.52) : Math.round(size * 0.71);
    ctx.font = `700 ${fontSize}px "SF Pro Rounded", "SF Pro Display", "Inter", system-ui, -apple-system, sans-serif`;

    const metrics = ctx.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.36;
    const descent = metrics.actualBoundingBoxDescent || fontSize * 0.36;
    const opticalY = size / 2 + (ascent - descent) * 0.5;

    if (isTwoDigits) {
        ctx.save();
        ctx.translate(size / 2, opticalY);
        ctx.scale(0.87, 1.0);
        ctx.fillText(text, 0, 0);
        ctx.restore();
    } else {
        ctx.fillText(text, size / 2, opticalY);
    }

    const img = ctx.getImageData(0, 0, size, size).data;
    const n = size * size;
    const outside = new Float32Array(n);
    const inside = new Float32Array(n);

    for (let i = 0; i < n; i++) {
        const a = img[i * 4 + 3] / 255;
        if (a >= 0.5) {
            outside[i] = 0;
            inside[i] = INF;
        } else {
            outside[i] = INF;
            inside[i] = 0;
        }
    }

    edt2d(outside, size, size);
    edt2d(inside, size, size);

    // Minkowski outward offset rounds every sharp convex corner into a circular arc;
    // 2 light Gaussian passes soften inner concave joins (e.g. '4', '7', '2') like surface tension.
    const cornerRoundPx = isTwoDigits ? 2.6 : 3.8;
    const sdf = new Float32Array(n);
    const tmp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const a = img[i * 4 + 3] / 255;
        const raw = a > 0 && a < 1 ? 0.5 - a : outside[i] - inside[i];
        sdf[i] = raw - cornerRoundPx;
    }

    // Gentle contour fillet pass (rounds inner sharp V-corners without blurring overall proportions)
    for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < size; y++) {
            const ym = Math.max(0, y - 1) * size;
            const y0 = y * size;
            const yp = Math.min(size - 1, y + 1) * size;
            for (let x = 0; x < size; x++) {
                const xm = Math.max(0, x - 1);
                const xp = Math.min(size - 1, x + 1);
                tmp[y0 + x] =
                    (sdf[ym + xm] + sdf[ym + x] * 2 + sdf[ym + xp] +
                        sdf[y0 + xm] * 2 + sdf[y0 + x] * 4 + sdf[y0 + xp] * 2 +
                        sdf[yp + xm] + sdf[yp + x] * 2 + sdf[yp + xp]) / 16;
            }
        }
        sdf.set(tmp);
    }

    // Wider smoothing copy strictly for silky-smooth interior bevel normals (prevents medial-axis creases)
    const smoothSdf = new Float32Array(n);
    smoothSdf.set(sdf);
    for (let pass = 0; pass < 5; pass++) {
        for (let y = 0; y < size; y++) {
            const ym = Math.max(0, y - 1) * size;
            const y0 = y * size;
            const yp = Math.min(size - 1, y + 1) * size;
            for (let x = 0; x < size; x++) {
                const xm = Math.max(0, x - 1);
                const xp = Math.min(size - 1, x + 1);
                tmp[y0 + x] =
                    (smoothSdf[ym + xm] + smoothSdf[ym + x] * 2 + smoothSdf[ym + xp] +
                        smoothSdf[y0 + xm] * 2 + smoothSdf[y0 + x] * 4 + smoothSdf[y0 + xp] * 2 +
                        smoothSdf[yp + xm] + smoothSdf[yp + x] * 2 + smoothSdf[yp + xp]) / 16;
            }
        }
        smoothSdf.set(tmp);
    }

    const out = new Uint8Array(n * 4);
    for (let y = 0; y < size; y++) {
        const ym = Math.max(0, y - 1) * size;
        const y0 = y * size;
        const yp = Math.min(size - 1, y + 1) * size;
        for (let x = 0; x < size; x++) {
            const xm = Math.max(0, x - 1);
            const xp = Math.min(size - 1, x + 1);
            const idx = y0 + x;

            const gx = (smoothSdf[y0 + xp] - smoothSdf[y0 + xm]) * 0.5;
            const gy = (smoothSdf[yp + x] - smoothSdf[ym + x]) * 0.5;
            const len = Math.hypot(gx, gy);
            const normDiv = Math.max(len, 1.0);
            const nx = Math.max(-1, Math.min(1, gx / normDiv));
            const ny = Math.max(-1, Math.min(1, gy / normDiv));

            const sdNorm = Math.max(0, Math.min(1, 0.5 + sdf[idx] / MAX_SDF_DIST));
            const o = idx * 4;
            out[o] = Math.round(sdNorm * 255);
            out[o + 1] = Math.round((0.5 + 0.5 * nx) * 255);
            out[o + 2] = Math.round((0.5 + 0.5 * ny) * 255);
            out[o + 3] = 255;
        }
    }
    return out;
}

// ---------------------------------------------------------------------------
// Apple iOS 26 / Glisse Optical Bezel Shader
// Ported from the exact optical equations in liquid-glass/engine.ts:
//  1. Quarter-circle bezel bend: pull = bend * (1 - sqrt((2 - x) * x))
//  2. Crystal-clear transparent interior (no milky fog) + 7-tap prism edge
//  3. Diagonal-vanishing iOS rim shine: |dot(dir, lightAxis)| (bright on TL & BR,
//     fading completely to 0 across TR & BL corners!)
//  4. Inner bevel refraction shading + warm bottom caustic
// ---------------------------------------------------------------------------
const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 v_uv;
void main() {
    vec2 p = POS[gl_VertexID];
    gl_Position = vec4(p, 0.0, 1.0);
    v_uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_photo;
uniform sampler2D u_sdf;
uniform vec2 u_photoCoverScale;
uniform vec2 u_lightDir;
uniform float u_speaking;       // 0.0 -> 1.0 smooth speaking blend
uniform float u_energy;         // 0.0 -> 1.0 real-time TTS RMS or natural speech cadence
uniform float u_time;           // elapsed seconds for orbital glint & acoustic liquid ripple
uniform float u_sdfPerCssPx;
uniform float u_bezelDepth;

vec3 samplePhoto(vec2 uv, float lod) {
    vec2 puv = (uv - 0.5) * u_photoCoverScale + 0.5;
    puv = clamp(puv, 0.002, 0.998);
    return textureLod(u_photo, puv, lod).rgb;
}

// Mirror-app inspired soft optical blur (equivalent to ~4-6dp backdrop blur before lens):
// 9-tap circular Gaussian + mipmap softening separates the glass numeral cleanly from busy photo textures
vec3 sampleFrostedPhoto(vec2 uv, float radius, float lod) {
    vec3 sum = samplePhoto(uv, lod) * 0.24;
    vec2 d1 = vec2(radius, 0.0);
    vec2 d2 = vec2(0.0, radius);
    vec2 d3 = vec2(radius * 0.7071, radius * 0.7071);
    vec2 d4 = vec2(radius * 0.7071, -radius * 0.7071);
    sum += (samplePhoto(uv + d1, lod) + samplePhoto(uv - d1, lod) +
            samplePhoto(uv + d2, lod) + samplePhoto(uv - d2, lod)) * 0.11;
    sum += (samplePhoto(uv + d3, lod) + samplePhoto(uv - d3, lod) +
            samplePhoto(uv + d4, lod) + samplePhoto(uv - d4, lod)) * 0.08;
    return sum;
}

vec3 adjustSat(vec3 c, float sat) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return max(mix(vec3(l), c, sat), 0.0);
}

void main() {
    vec4 s = texture(u_sdf, v_uv);
    float dPx = (s.r - 0.5) * ${MAX_SDF_DIST.toFixed(1)}; // < 0 inside glyph, > 0 outside
    vec2 grad = s.gb * 2.0 - 1.0;

    // Screen-space derivative AA: razor-sharp & smooth at both 44px mobile and 96px desktop
    float aa = max(fwidth(dPx), 0.75);
    float mask = smoothstep(aa * 0.82, -aa * 0.82, dPx);

    // Subtle physical contact shadow beneath the clear glass digit
    vec4 sShadow = texture(u_sdf, v_uv - vec2(0.0, 0.018));
    float dShadowPx = (sShadow.r - 0.5) * ${MAX_SDF_DIST.toFixed(1)};
    float shadowAlpha = smoothstep(9.5 + aa, -1.5, dShadowPx) * 0.30 * (1.0 - mask);

    if (mask < 0.004) {
        if (shadowAlpha < 0.003) discard;
        outColor = vec4(0.0, 0.0, 0.0, shadowAlpha);
        return;
    }

    float inset = max(0.0, -dPx);

    // --- 1. Glisse / iOS 26 Quarter-Circle Bezel Refraction + Calm Deep Breathing ---
    // x = 0 at outer edge (infinite slope!), x = 1 at inner end of bezel (calm clear center)
    float x = clamp(inset / u_bezelDepth, 0.0, 1.0);
    float pullCurve = 1.0 - sqrt(max(0.0, (2.0 - x) * x));

    // Calm ~4.5s inhale/exhale breathing cycle (eased sine so peaks & valleys linger naturally),
    // gently deepened by viscous-smoothed voice energy without any rapid jitter
    float rawBreath = sin(u_time * 1.40 - 1.5708) * 0.5 + 0.5;
    float breathWave = rawBreath * rawBreath * (3.0 - 2.0 * rawBreath); // smoothstep ease-in-out breath
    float voicePulse = u_speaking * (0.62 * breathWave + 0.38 * u_energy);

    // Gentle, fluid lens inhale/exhale (no rapid ripple wiggle)
    float lensZoom = 1.06 + voicePulse * 0.075;
    float refractAmt = 0.088 + voicePulse * 0.026;

    // Very slow, barely-perceptible liquid tide drift (like deep calm water, ~6s period)
    float tidePhase = u_time * 1.05 + v_uv.y * 2.2;
    vec2 calmTide = vec2(sin(tidePhase), cos(tidePhase * 0.85)) * (u_speaking * 0.0018 * breathWave) * smoothstep(0.0, 4.0, inset);

    // Gentle convex lens zoom + steep inward wrap around the curved rim
    vec2 zoomedUv = 0.5 + (v_uv - 0.5) / lensZoom;
    vec2 pullVec = grad * pullCurve * refractAmt;
    vec2 baseUv = zoomedUv - pullVec + calmTide;

    // 7-tap smooth optical dispersion along the bezel pull + soft interior optical blur (vibrancy -> blur -> lens)
    vec2 spread = pullVec * (0.24 + voicePulse * 0.08);
    float frostRadius = mix(0.012, 0.024, smoothstep(0.0, 0.7, x)) * (1.0 - voicePulse * 0.12);
    float frostLod = mix(0.85, 1.45, smoothstep(0.0, 0.7, x)) * (1.0 - voicePulse * 0.10);

    vec3 glass;
    if (dot(spread, spread) > 0.000012) {
        // Curved rim: preserve crisp 7-tap spectral refraction with light optical softening
        vec3 a = sampleFrostedPhoto(baseUv + spread, frostRadius * 0.75, frostLod * 0.75);
        vec3 b = samplePhoto(baseUv + spread * 0.6667, frostLod);
        vec3 c = samplePhoto(baseUv + spread * 0.3333, frostLod);
        vec3 d = sampleFrostedPhoto(baseUv, frostRadius, frostLod);
        vec3 f = samplePhoto(baseUv - spread * 0.3333, frostLod);
        vec3 g = samplePhoto(baseUv - spread * 0.6667, frostLod);
        vec3 k = sampleFrostedPhoto(baseUv - spread, frostRadius * 0.75, frostLod * 0.75);
        glass = vec3(
            (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
            (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0,
            (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5
        );
    } else {
        // Interior: silky soft-focus frosted glass so digit reads effortlessly over busy photos
        glass = sampleFrostedPhoto(baseUv, frostRadius, frostLod);
    }

    // Apple vibrancy(): jewel-like saturation + gentle adaptive clarity lift for effortless legibility
    glass = adjustSat(glass, 1.26 + voicePulse * 0.12);
    float bgLum = dot(glass, vec3(0.2126, 0.7152, 0.0722));

    // Crystal-clear adaptive lift; warm champagne-gold glow inhales and exhales calmly
    vec3 tintCol = mix(vec3(0.98, 0.99, 1.0), vec3(1.0, 0.91, 0.62), u_speaking * (0.55 + 0.45 * voicePulse));
    float tintAmt = 0.11 + 0.11 * (1.0 - bgLum) + voicePulse * 0.09;
    glass = mix(glass, tintCol, clamp(tintAmt, 0.0, 0.34));

    // --- 2. Inner Bevel Depth Shading + Slow Gliding Specular Sheen + Breathing Caustic ---
    float gradLen = length(grad);
    vec2 dir = gradLen > 0.008 ? grad / gradLen : vec2(0.0, -1.0);
    float edgeFade = clamp(gradLen * 1.4, 0.0, 1.0);

    float up = clamp(-dir.y, 0.0, 1.0) * edgeFade;
    float left = clamp(-dir.x, 0.0, 1.0) * edgeFade;
    float right = clamp(dir.x, 0.0, 1.0) * edgeFade;
    float down = clamp(dir.y, 0.0, 1.0) * edgeFade;

    // Subtle dark refraction ring just inside the bevel (creates true 3D glass thickness on bright backgrounds!)
    float innerBand = smoothstep(u_bezelDepth * 0.55, u_bezelDepth * 0.08, inset) * smoothstep(0.0, aa * 1.1, inset);
    glass *= 1.0 - innerBand * (up * 0.45 + left * 0.35 + right * 0.18 + down * 0.10) * 0.34;

    // Unhurried, luxurious orbital light glide (~13.5s full revolution = ~6.8s per half-symmetry sweep)
    float orbitAngle = 0.7854 + u_time * 0.46;
    vec2 orbitDir = vec2(cos(orbitAngle), sin(orbitAngle));
    vec2 restLightAxis = normalize(vec2(1.0 - u_lightDir.x * 0.30, 1.0 - u_lightDir.y * 0.30));
    vec2 lightAxis = normalize(mix(restLightAxis, orbitDir, u_speaking));

    // Delicate specular sheen on curved bevels
    vec3 N = normalize(vec3(grad * pullCurve * 1.25, max(0.25, 1.0 - pullCurve * 0.72)));
    vec3 L = normalize(vec3(-lightAxis.x * 0.80, -lightAxis.y * 0.80, 0.58));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float bevelSpec = pow(max(dot(N, H), 0.0), 30.0) * (pullCurve + voicePulse * 0.14);
    float fresnel = pow(clamp(1.0 - N.z, 0.0, 1.0), 4.2);

    vec3 specCol = mix(vec3(1.0), vec3(1.0, 0.95, 0.76), u_speaking);
    glass += specCol * (bevelSpec * (0.65 + voicePulse * 0.32) + fresnel * (up * 0.5 + left * 0.5 + voicePulse * 0.25) * 0.28);

    // Slow, serene caustic warmth gently rising and falling with the breath
    float causticBreath = smoothstep(0.15, 0.95, v_uv.y) * (0.5 + 0.5 * sin(u_time * 1.40 - v_uv.y * 1.8));
    vec3 causticCol = mix(vec3(1.0, 0.96, 0.90), vec3(1.0, 0.84, 0.40), u_speaking);
    glass += causticCol * (down * smoothstep(0.0, u_bezelDepth * 0.6, inset) * (1.0 - x * 0.6) * 0.10 + voicePulse * causticBreath * 0.10);

    // --- 3. Signature iOS 26 Diagonal-Vanishing / Slow-Gliding Bezel Rim Shine ---
    float axisDot = dot(dir, lightAxis) * edgeFade;
    float toLight = abs(axisDot) * (1.38 + voicePulse * 0.22);
    float sideGain = (axisDot < 0.0 ? 0.94 : 0.68) * (1.0 + voicePulse * 0.20);

    float rimWidthSdf = max((1.30 + voicePulse * 0.32) * u_sdfPerCssPx, aa * 1.65) * sqrt(max(1.0, toLight));
    float along = inset / max(rimWidthSdf, 0.001);
    if (along < 1.0) {
        float rimCurve = (1.0 - pow(along, 1.5)) * smoothstep(0.0, aa * 0.45, inset);
        float shine = sideGain * pow(clamp(toLight, 0.0, 1.0), 1.45) * rimCurve;
        glass = mix(glass, specCol, clamp(shine, 0.0, 0.97));
    }

    vec3 col = clamp(glass, 0.0, 1.0);
    float outAlpha = mask + shadowAlpha * (1.0 - mask);
    outColor = vec4(col * mask, outAlpha);
}
`;

interface DigitView {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    text: string;
    imgEl: HTMLImageElement | null;
    isSpeaking: boolean;
    speakBlend: number;
    dirty: boolean;
    onReady: () => void;
    ready: boolean;
}

class LiquidGlassDigitEngine {
    private glCanvas: HTMLCanvasElement;
    private gl: WebGL2RenderingContext;
    private program: WebGLProgram;
    private vao: WebGLVertexArrayObject;
    private uPhoto: WebGLUniformLocation | null;
    private uSdf: WebGLUniformLocation | null;
    private uPhotoCoverScale: WebGLUniformLocation | null;
    private uLightDir: WebGLUniformLocation | null;
    private uSpeaking: WebGLUniformLocation | null;
    private uEnergy: WebGLUniformLocation | null;
    private uTime: WebGLUniformLocation | null;
    private uSdfPerCssPx: WebGLUniformLocation | null;
    private uBezelDepth: WebGLUniformLocation | null;

    private sdfTextures = new Map<string, WebGLTexture>();
    private photoTextures = new WeakMap<HTMLImageElement, { tex: WebGLTexture; src: string; coverX: number; coverY: number }>();
    private views = new Set<DigitView>();
    private rafId: number | null = null;
    private lastFrameTime = 0;
    private smoothEnergy = 0;
    private pointerX = 0.5;
    private pointerY = 0.35;
    private hasPointer = false;

    constructor() {
        this.glCanvas = document.createElement('canvas');
        this.glCanvas.width = 384;
        this.glCanvas.height = 384;
        const gl = this.glCanvas.getContext('webgl2', {
            alpha: true,
            antialias: false,
            premultipliedAlpha: true,
            preserveDrawingBuffer: true,
        });
        if (!gl) throw new Error('WebGL2 unavailable');
        this.gl = gl;

        const vs = this.compile(gl.VERTEX_SHADER, VERT_SRC);
        const fs = this.compile(gl.FRAGMENT_SHADER, FRAG_SRC);
        const prog = gl.createProgram()!;
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(prog) || 'Shader link failed');
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        this.program = prog;
        this.vao = gl.createVertexArray()!;

        this.uPhoto = gl.getUniformLocation(prog, 'u_photo');
        this.uSdf = gl.getUniformLocation(prog, 'u_sdf');
        this.uPhotoCoverScale = gl.getUniformLocation(prog, 'u_photoCoverScale');
        this.uLightDir = gl.getUniformLocation(prog, 'u_lightDir');
        this.uSpeaking = gl.getUniformLocation(prog, 'u_speaking');
        this.uEnergy = gl.getUniformLocation(prog, 'u_energy');
        this.uTime = gl.getUniformLocation(prog, 'u_time');
        this.uSdfPerCssPx = gl.getUniformLocation(prog, 'u_sdfPerCssPx');
        this.uBezelDepth = gl.getUniformLocation(prog, 'u_bezelDepth');

        if (typeof window !== 'undefined') {
            window.addEventListener('pointermove', this.onPointerMove, { passive: true });
        }
    }

    private compile(type: number, src: string): WebGLShader {
        const gl = this.gl;
        const sh = gl.createShader(type)!;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
        }
        return sh;
    }

    private onPointerMove = (e: PointerEvent) => {
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointer = true;
        for (const v of this.views) v.dirty = true;
        this.scheduleRender();
    };

    private getSdfTexture(text: string): WebGLTexture {
        let tex = this.sdfTextures.get(text);
        if (tex) return tex;

        const gl = this.gl;
        const pixels = buildGlyphSdfData(text);
        tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SDF_SIZE, SDF_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.sdfTextures.set(text, tex);
        return tex;
    }

    private getPhotoTexture(img: HTMLImageElement): { tex: WebGLTexture; coverX: number; coverY: number } | null {
        if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return null;
        const existing = this.photoTextures.get(img);
        if (existing && existing.src === img.currentSrc) return existing;

        const gl = this.gl;
        const tex = existing?.tex ?? gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        try {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_2D);
        } catch {
            return null;
        }

        const aspect = img.naturalWidth / img.naturalHeight;
        const coverX = aspect > 1 ? 1 / aspect : 1;
        const coverY = aspect < 1 ? aspect : 1;
        const entry = { tex, src: img.currentSrc, coverX, coverY };
        this.photoTextures.set(img, entry);
        return entry;
    }

    public add(view: DigitView) {
        this.views.add(view);
        view.dirty = true;
        this.scheduleRender();
    }

    public remove(view: DigitView) {
        this.views.delete(view);
    }

    public markDirty(view: DigitView) {
        view.dirty = true;
        this.scheduleRender();
    }

    public scheduleRender() {
        if (this.rafId !== null) return;
        this.rafId = requestAnimationFrame((now) => {
            this.rafId = null;
            this.renderAll(now);
        });
    }

    private sampleSpeechEnergy(timeSec: number, dt: number): number {
        const live = AudioService.getInstance().getLiveSpeechEnergy();
        let target: number;
        if (live >= 0) {
            target = live;
        } else {
            // Calm, slow multi-tide modulation (~4.5s & ~10s periods, zero rapid syllable jitter)
            const slowWave = Math.sin(timeSec * 1.35) * 0.5 + 0.5;
            const deepTide = Math.sin(timeSec * 0.62 + 0.9) * 0.35 + 0.65;
            target = Math.min(1, Math.max(0, 0.15 + 0.65 * slowWave * deepTide));
        }
        // Heavy viscous liquid damping: slow, graceful rise & even slower exhale (never twitchy)
        const rate = target > this.smoothEnergy ? 3.2 : 1.8;
        this.smoothEnergy += (target - this.smoothEnergy) * Math.min(1, dt * rate);
        return this.smoothEnergy;
    }

    private renderAll(nowMs: number) {
        const gl = this.gl;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const dt = this.lastFrameTime > 0 ? Math.min(0.05, (nowMs - this.lastFrameTime) / 1000) : 0.016;
        this.lastFrameTime = nowMs;
        const timeSec = nowMs * 0.001;

        let anyAnimating = false;
        let energy = 0;
        let hasActiveSpeaker = false;
        for (const v of this.views) {
            if (v.isSpeaking || v.speakBlend > 0.004) {
                hasActiveSpeaker = true;
                break;
            }
        }
        if (hasActiveSpeaker) {
            energy = this.sampleSpeechEnergy(timeSec, dt);
        } else {
            this.smoothEnergy = 0;
        }

        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);

        for (const view of this.views) {
            const targetSpeak = view.isSpeaking ? 1 : 0;
            const deltaSpeak = targetSpeak - view.speakBlend;
            const transitioning = Math.abs(deltaSpeak) > 0.003;
            if (transitioning) {
                // Soft ~0.85s inhale when starting to speak, ~1.1s gentle exhale when finishing
                const blendRate = targetSpeak > view.speakBlend ? 3.2 : 2.4;
                view.speakBlend += deltaSpeak * Math.min(1, dt * blendRate);
                if (Math.abs(targetSpeak - view.speakBlend) <= 0.003) view.speakBlend = targetSpeak;
            }

            const isAnimatingThisView = view.isSpeaking || transitioning;
            if (isAnimatingThisView) anyAnimating = true;

            // Only re-render idle players when dirty (pointermove/resize/image load);
            // the 1 speaking player animates smoothly at 60fps with zero wasted GPU on idle players!
            if (!view.dirty && !isAnimatingThisView) continue;

            const { canvas, ctx, imgEl, text } = view;
            if (!imgEl) continue;

            const rect = canvas.getBoundingClientRect();
            const layoutW = canvas.offsetWidth || rect.width;
            const layoutH = canvas.offsetHeight || rect.height;
            if (layoutW < 4 || layoutH < 4) continue;

            const photo = this.getPhotoTexture(imgEl);
            if (!photo) continue;

            const targetW = Math.min(384, Math.max(64, Math.round(layoutW * dpr)));
            const targetH = Math.min(384, Math.max(64, Math.round(layoutH * dpr)));

            if (this.glCanvas.width !== targetW || this.glCanvas.height !== targetH) {
                this.glCanvas.width = targetW;
                this.glCanvas.height = targetH;
            }
            if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
            }

            let lx = 0;
            let ly = 0;
            if (this.hasPointer) {
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                lx = Math.max(-1, Math.min(1, (this.pointerX - cx) / 260));
                ly = Math.max(-1, Math.min(1, (this.pointerY - cy) / 260));
            }

            const sdfPerCssPx = SDF_SIZE / Math.max(layoutW, 1);
            const bezelDepth = text.length > 1 ? 8.5 : 12.0;

            gl.viewport(0, 0, targetW, targetH);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, photo.tex);
            gl.uniform1i(this.uPhoto, 0);

            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.getSdfTexture(text));
            gl.uniform1i(this.uSdf, 1);

            gl.uniform2f(this.uPhotoCoverScale, photo.coverX, photo.coverY);
            gl.uniform2f(this.uLightDir, lx, ly);
            gl.uniform1f(this.uSpeaking, view.speakBlend);
            gl.uniform1f(this.uEnergy, view.speakBlend > 0.004 ? energy : 0.0);
            gl.uniform1f(this.uTime, timeSec);
            gl.uniform1f(this.uSdfPerCssPx, sdfPerCssPx);
            gl.uniform1f(this.uBezelDepth, bezelDepth);

            gl.drawArrays(gl.TRIANGLES, 0, 3);

            ctx.clearRect(0, 0, targetW, targetH);
            ctx.drawImage(this.glCanvas, 0, 0, targetW, targetH);
            view.dirty = false;

            if (!view.ready) {
                view.ready = true;
                view.onReady();
            }
        }

        if (anyAnimating) {
            this.scheduleRender();
        } else {
            this.lastFrameTime = 0;
        }
    }
}

let sharedEngine: LiquidGlassDigitEngine | null = null;
let engineFailed = false;

function getDigitEngine(): LiquidGlassDigitEngine | null {
    if (engineFailed) return null;
    if (sharedEngine) return sharedEngine;
    try {
        sharedEngine = new LiquidGlassDigitEngine();
        return sharedEngine;
    } catch {
        engineFailed = true;
        return null;
    }
}

export const LiquidGlassDigit: React.FC<LiquidGlassDigitProps> = ({
    text,
    imgEl,
    imgLoaded,
    isSpeaking,
    isPortrait,
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const viewRef = useRef<DigitView | null>(null);
    const [glReady, setGlReady] = useState(false);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !imgLoaded || !imgEl) return;
        const ctx = canvas.getContext('2d');
        const engine = getDigitEngine();
        if (!ctx || !engine) return;

        const view: DigitView = {
            canvas,
            ctx,
            text,
            imgEl,
            isSpeaking,
            speakBlend: isSpeaking ? 1 : 0,
            dirty: true,
            ready: false,
            onReady: () => setGlReady(true),
        };
        viewRef.current = view;

        engine.add(view);
        const ro = new ResizeObserver(() => engine.markDirty(view));
        ro.observe(canvas);

        return () => {
            ro.disconnect();
            engine.remove(view);
            if (viewRef.current === view) viewRef.current = null;
        };
    }, [text, imgEl, imgLoaded]);

    // Smoothly transition speaking state in-place without tearing down the WebGL view!
    useEffect(() => {
        const view = viewRef.current;
        const engine = getDigitEngine();
        if (view && engine) {
            view.isSpeaking = isSpeaking;
            engine.markDirty(view);
        }
    }, [isSpeaking]);

    return (
        <div className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none select-none">
            <canvas
                ref={canvasRef}
                aria-hidden="true"
                className={clsx(
                    'w-full h-full transition-opacity duration-200',
                    glReady ? 'opacity-100' : 'opacity-0'
                )}
            />

            <span className="sr-only">{text}</span>
            {!glReady && (
                <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                    <span
                        className={clsx(
                            'absolute font-black tracking-tighter leading-none text-black/25 blur-[2px] translate-y-[1px]',
                            isPortrait ? 'text-6xl' : 'text-5xl sm:text-6xl md:text-7xl lg:text-8xl'
                        )}
                    >
                        {text}
                    </span>
                    <span
                        className={clsx(
                            'relative font-black tracking-tighter leading-none text-transparent bg-clip-text',
                            isPortrait ? 'text-6xl' : 'text-5xl sm:text-6xl md:text-7xl lg:text-8xl',
                            isSpeaking
                                ? 'bg-gradient-to-b from-amber-100/80 via-amber-200/10 to-amber-500/10'
                                : 'bg-gradient-to-b from-white/80 via-white/5 to-white/15'
                        )}
                        style={{
                            WebkitTextStroke: isSpeaking
                                ? '1px rgba(253, 224, 71, 0.5)'
                                : '1px rgba(255, 255, 255, 0.45)',
                        }}
                    >
                        {text}
                    </span>
                </div>
            )}
        </div>
    );
};

export default LiquidGlassDigit;
