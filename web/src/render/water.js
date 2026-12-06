import { POOL_RADIUS } from '../sim/world.js';

const CALM = new Float32Array(3);
const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec3 uCam;    // world x, world y, device pixels per world unit
uniform float uTime;  // drives the caustics
uniform float uClock; // drives ripples, same clock as their start times
uniform float uR;
uniform vec4 uRip[4]; // x, y, start time, strength
uniform float uNight; // 0 by day, 1 at the darkest hour
uniform vec3 uWx;     // storm, plankton bloom, red tide: 0 to 1 each

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Distance to the nearest edge between moving cells; thin bright lines read as caustics.
float cellEdge(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.5 + 0.42 * sin(t + 6.2831 * vec2(hash(i + g), hash(i + g + 17.3)));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return sqrt(d2) - sqrt(d1);
}
float caustics(vec2 p, float t) {
  p += 0.45 * (1.0 + uWx.x) * vec2(sin(p.y * 1.3 + t * 0.8), cos(p.x * 1.1 - t * 0.7));
  float a = 1.0 - smoothstep(0.0, 0.08, cellEdge(p, t));
  float b = 1.0 - smoothstep(0.0, 0.08, cellEdge(p * 1.41 + vec2(3.7, 1.9), t * 1.13 + 2.0));
  return a * 0.55 + b * 0.35 + a * b * 0.9;
}
float ripples(vec2 w) {
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = uRip[i];
    float age = uClock - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.2) continue;
    float band = (length(w - r.xy) - age * 120.0) / 10.0;
    total += r.w * exp(-band * band) * sin(band * 2.4) * (1.0 - age / 2.2);
  }
  return total;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 w = (px - 0.5 * uRes) / uCam.z + uCam.xy;
  float r = length(w) / uR;
  float a = atan(w.y, w.x + 1e-5);
  float rim = 1.0 + 0.045 * sin(5.0 * a + 1.3) + 0.03 * sin(11.0 * a + 0.4) + 0.018 * sin(23.0 * a + 2.1);
  float depth = clamp(1.0 - r / rim, 0.0, 1.0);
  float rp = ripples(w);

  vec3 sand = vec3(0.80, 0.71, 0.54);
  sand *= 0.88 + 0.14 * noise(w * 0.04) + 0.08 * noise(w * 0.9);
  sand *= 0.95 + 0.05 * sin(w.x * 0.07 + w.y * 0.03 + 4.0 * noise(w * 0.015));
  vec3 water = mix(sand, vec3(0.10, 0.36, 0.38), 0.22 + 0.5 * pow(depth, 0.7));
  water += vec3(1.0, 0.98, 0.86) * caustics((w + rp * 8.0) / 75.0, uTime * 0.7) * (0.10 + 0.14 * (1.0 - depth));
  water += vec3(1.0, 0.99, 0.92) * rp * 0.16;
  water *= 1.0 - 0.5 * smoothstep(rim - 0.1, rim, r);

  vec3 rock = vec3(0.22, 0.21, 0.18) * (0.7 + 0.45 * noise(w * 0.05) + 0.25 * noise(w * 0.35));
  rock = mix(rock, vec3(0.27, 0.33, 0.22), smoothstep(0.55, 0.8, noise(w * 0.025 + 7.0)));
  rock *= 0.85 + 0.25 * (1.0 - smoothstep(rim, rim + 0.05, r));
  water = mix(water, water * vec3(0.82, 1.1, 0.72), uWx.y * 0.7);
  water = mix(water, water * vec3(1.3, 0.72, 0.66), uWx.z * 0.6);
  water *= 1.0 - 0.18 * uWx.x;
  vec3 col = mix(water, rock, smoothstep(rim, rim + 0.006, r));
  gl_FragColor = vec4(mix(col, col * vec3(0.22, 0.3, 0.48), uNight * 0.8), 1.0);
}`;

/**
 * Sunlit rock-pool water drawn by a WebGL shader on its own canvas.
 * Returns null when WebGL is unavailable so callers can fall back to a flat color.
 */
export function createWater(canvas) {
  let gl = null, u = null, ratio = 1, width = 1, height = 1, lost = false;

  function init() {
    const shader = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const at = (name) => gl.getUniformLocation(prog, name);
    u = { res: at('uRes'), cam: at('uCam'), time: at('uTime'), clock: at('uClock'), radius: at('uR'), rip: at('uRip'), night: at('uNight'), wx: at('uWx') };
    gl.uniform1f(u.radius, POOL_RADIUS);
  }

  function applySize() {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.res, canvas.width, canvas.height);
  }

  try {
    gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return null;
    init();
  } catch (err) {
    console.warn('Water shader unavailable; using flat water.', err);
    return null;
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { init(); applySize(); lost = false; });

  return {
    resize(w, h, devicePixelRatio) {
      width = w; height = h; ratio = devicePixelRatio;
      if (!lost) applySize();
    },
    draw(x, y, scale, time, clock, ripples, night = 0, weather = CALM) {
      if (lost) return;
      gl.uniform1f(u.night, night);
      gl.uniform3fv(u.wx, weather);
      gl.uniform3f(u.cam, x, y, scale * ratio);
      gl.uniform1f(u.time, time);
      gl.uniform1f(u.clock, clock);
      gl.uniform4fv(u.rip, ripples);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
