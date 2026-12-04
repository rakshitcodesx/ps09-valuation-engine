import { useEffect, useRef } from 'react';
import './PixelSnow.css';

const VARIANT_INDEX = {
  square: 0,
  round: 1,
  snowflake: 2,
};

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;
layout(location = 1) in vec2 aPos;
layout(location = 2) in float aDepth;
layout(location = 3) in float aPhase;
layout(location = 4) in float aScale;

uniform vec2 uResolution;
uniform float uTime;
uniform float uPixelSize;
uniform float uVariant;

out vec2 vUv;
out float vDepth;
out float vTwinkle;
out float vVariant;

void main() {
  float spriteCells = 7.0;
  float px = max(1.0, uPixelSize) * aScale;
  float quadPx = spriteCells * px;

  vec2 snappedCenter = floor(aPos / max(1.0, uPixelSize)) * max(1.0, uPixelSize);
  vec2 worldPos = snappedCenter + aQuadPos * quadPx;

  vec2 clipPos = (worldPos / uResolution) * 2.0 - 1.0;
  clipPos.y = -clipPos.y;

  gl_Position = vec4(clipPos, 0.0, 1.0);
  vUv = aQuadPos + 0.5;
  vDepth = aDepth;
  vTwinkle = 0.78 + 0.22 * sin(uTime * (1.4 + aDepth * 1.6) + aPhase);
  vVariant = uVariant;
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in float vDepth;
in float vTwinkle;
in float vVariant;

uniform sampler2D uAtlas;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uLightMode;

out vec4 outColor;

void main() {
  float cellWidth = 1.0 / 3.0;
  vec2 atlasUv = vec2((vVariant + clamp(vUv.x, 0.0, 0.999)) * cellWidth, clamp(vUv.y, 0.0, 0.999));
  float mask = texture(uAtlas, atlasUv).r;

  // Subtle pixel glow / halo around core sprite
  float dCenter = length(vUv - 0.5) * 2.0;
  float glow = smoothstep(1.0, 0.2, dCenter) * (uLightMode > 0.5 ? 0.08 : 0.22);

  float depthAlpha = mix(0.28, 0.92, vDepth);
  float finalAlpha = clamp((mask * 0.95 + glow) * depthAlpha * vTwinkle * uOpacity, 0.0, 1.0);

  if (finalAlpha < 0.01) {
    discard;
  }

  outColor = vec4(uColor * finalAlpha, finalAlpha);
}
`;

function hexToRgbNorm(hex) {
  const cleaned = String(hex || '#0E1113').replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [14 / 255, 17 / 255, 19 / 255];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function createSpriteAtlasTexture(gl) {
  // 3 cells side-by-side, each 7x7 pixels = 21x7 RGBA texture
  const cell = 7;
  const width = cell * 3;
  const height = cell;
  const data = new Uint8Array(width * height * 4);

  const square = [
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
  ];

  const round = [
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 1, 1, 1, 1, 1, 0],
    [0, 1, 1, 1, 1, 1, 0],
    [0, 1, 1, 1, 1, 1, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
  ];

  const snowflake = [
    [0, 0, 0, 1, 0, 0, 0],
    [0, 1, 0, 1, 0, 1, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [1, 1, 1, 1, 1, 1, 1],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 1, 0, 1, 0, 1, 0],
    [0, 0, 0, 1, 0, 0, 0],
  ];

  const shapes = [square, round, snowflake];
  for (let s = 0; s < shapes.length; s += 1) {
    const grid = shapes[s];
    for (let r = 0; r < cell; r += 1) {
      for (let c = 0; c < cell; c += 1) {
        const val = grid[r][c] ? 255 : 0;
        const x = s * cell + c;
        const idx = (r * width + x) * 4;
        data[idx] = val;
        data[idx + 1] = val;
        data[idx + 2] = val;
        data[idx + 3] = 255;
      }
    }
  }

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

export function PixelSnow({
  color = '#0E1113',
  lightMode = true,
  variant = 'snowflake',
  density = 0.45,
  speed = 1,
  wind = 0.25,
  pixelSize = 3,
  mouseInteraction = true,
  opacity = 0.75,
  className = '',
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
    });
    if (!gl) return undefined;

    const program = createProgram(gl, VERTEX_SHADER_SRC, FRAGMENT_SHADER_SRC);
    if (!program) return undefined;

    const atlasTex = createSpriteAtlasTexture(gl);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // Static centered unit quad (-0.5..0.5)
    const quadVerts = new Float32Array([
      -0.5, -0.5,
      0.5, -0.5,
      -0.5, 0.5,
      -0.5, 0.5,
      0.5, -0.5,
      0.5, 0.5,
    ]);
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Instance data buffer: [x, y, depth, phase, scale] = 5 floats per particle
    const floatsPerInstance = 5;
    const instanceBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);

    const stride = floatsPerInstance * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 8);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 12);
    gl.vertexAttribDivisor(3, 1);

    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(4, 1);

    gl.bindVertexArray(null);

    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uPixelSize = gl.getUniformLocation(program, 'uPixelSize');
    const uVariant = gl.getUniformLocation(program, 'uVariant');
    const uAtlas = gl.getUniformLocation(program, 'uAtlas');
    const uColor = gl.getUniformLocation(program, 'uColor');
    const uOpacity = gl.getUniformLocation(program, 'uOpacity');
    const uLightMode = gl.getUniformLocation(program, 'uLightMode');

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let cssW = 0;
    let cssH = 0;
    let dpr = 1;
    let particles = [];
    let instanceData = new Float32Array(0);

    const pointer = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      lastX: 0,
      lastY: 0,
      hasLast: false,
    };

    const seedParticles = () => {
      const area = Math.max(1, cssW * cssH);
      const count = Math.min(
        420,
        Math.max(70, Math.floor((area / 12000) * Math.max(0.1, density) * 2.2))
      );
      particles = Array.from({ length: count }, (_, idx) => {
        const layer = idx % 3;
        const depth = layer === 0 ? 0.25 : layer === 1 ? 0.6 : 0.95;
        return {
          x: Math.random() * cssW,
          y: Math.random() * cssH,
          vxOffset: 0,
          vyOffset: 0,
          baseVy: (18 + depth * 28) * speed,
          baseVx: (wind * 22 + (Math.random() - 0.35) * 8) * (0.6 + depth * 0.5),
          swayAmp: 6 + depth * 10,
          swayFreq: 0.45 + Math.random() * 0.65,
          depth,
          phase: Math.random() * Math.PI * 2,
          scale: layer === 0 ? 0.45 : layer === 1 ? 0.72 : 1.0,
        };
      });
      instanceData = new Float32Array(count * floatsPerInstance);
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      cssW = Math.max(1, rect.width || window.innerWidth);
      cssH = Math.max(1, rect.height || window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      seedParticles();
    };

    const handlePointerMove = (event) => {
      if (!mouseInteraction) return;
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      if (px < -40 || py < -40 || px > cssW + 40 || py > cssH + 40) {
        pointer.active = false;
        pointer.hasLast = false;
        return;
      }
      pointer.active = true;
      if (pointer.hasLast) {
        const dx = px - pointer.lastX;
        const dy = py - pointer.lastY;
        pointer.vx = pointer.vx * 0.65 + Math.max(-40, Math.min(40, dx)) * 0.35;
        pointer.vy = pointer.vy * 0.65 + Math.max(-40, Math.min(40, dy)) * 0.35;
      }
      pointer.x = px;
      pointer.y = py;
      pointer.lastX = px;
      pointer.lastY = py;
      pointer.hasLast = true;
    };

    const handlePointerLeave = () => {
      pointer.active = false;
      pointer.hasLast = false;
    };

    const rgb = hexToRgbNorm(color);
    const variantIdx = VARIANT_INDEX[variant] ?? VARIANT_INDEX.snowflake;

    const renderFrame = (t, dt) => {
      pointer.vx *= 0.92;
      pointer.vy *= 0.92;

      const repulseRadius = 110;
      const repulseRadiusSq = repulseRadius * repulseRadius;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (dt > 0) {
          if (mouseInteraction && pointer.active) {
            const dx = p.x - pointer.x;
            const dy = p.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 0.001 && distSq < repulseRadiusSq) {
              const dist = Math.sqrt(distSq);
              const falloff = 1 - dist / repulseRadius;
              const push = falloff * falloff * (90 + p.depth * 70);
              p.vxOffset += (dx / dist) * push * dt + pointer.vx * falloff * 0.25;
              p.vyOffset += (dy / dist) * push * dt + pointer.vy * falloff * 0.25;
            }
          }

          p.vxOffset *= 0.94;
          p.vyOffset *= 0.94;

          p.x += (p.baseVx + p.vxOffset) * dt;
          p.y += (p.baseVy + p.vyOffset) * dt;

          if (p.y > cssH + 24) {
            p.y = -24;
            p.x = Math.random() * cssW;
            p.vxOffset = 0;
            p.vyOffset = 0;
          } else if (p.y < -36) {
            p.y = cssH + 16;
          }
          if (p.x > cssW + 24) p.x = -24;
          else if (p.x < -24) p.x = cssW + 24;
        }

        const swayX = p.x + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp;
        const base = i * floatsPerInstance;
        instanceData[base] = swayX;
        instanceData[base + 1] = p.y;
        instanceData[base + 2] = p.depth;
        instanceData[base + 3] = p.phase;
        instanceData[base + 4] = p.scale;
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      if (lightMode) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      }

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);

      gl.uniform1i(uAtlas, 0);
      gl.uniform2f(uResolution, cssW, cssH);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uPixelSize, pixelSize);
      gl.uniform1f(uVariant, variantIdx);
      gl.uniform3f(uColor, rgb[0], rgb[1], rgb[2]);
      gl.uniform1f(uOpacity, opacity);
      gl.uniform1f(uLightMode, lightMode ? 1 : 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);
      gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.DYNAMIC_DRAW);

      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, particles.length);
      gl.bindVertexArray(null);
    };

    resize();
    renderFrame(0, 0);

    window.addEventListener('resize', resize);
    if (mouseInteraction) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('blur', handlePointerLeave);
      document.addEventListener('mouseleave', handlePointerLeave);
    }

    let rafId = 0;
    let startTs = null;
    let lastTs = null;

    const tick = (ts) => {
      if (startTs === null) startTs = ts;
      if (lastTs === null) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      const t = (ts - startTs) / 1000;
      lastTs = ts;
      renderFrame(t, dt);
      rafId = window.requestAnimationFrame(tick);
    };

    if (!prefersReduced) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      if (mouseInteraction) {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('blur', handlePointerLeave);
        document.removeEventListener('mouseleave', handlePointerLeave);
      }
      gl.deleteBuffer(quadBuf);
      gl.deleteBuffer(instanceBuf);
      gl.deleteTexture(atlasTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, [color, lightMode, variant, density, speed, wind, pixelSize, mouseInteraction, opacity]);

  return (
    <div className={`pixel-snow-container ${className}`.trim()} aria-hidden="true">
      <canvas ref={canvasRef} className="pixel-snow-canvas" />
    </div>
  );
}
