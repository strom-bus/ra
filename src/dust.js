import * as THREE from 'three';

// Dust: what is left of a chunk that breaks off the form.
// Each chunk flies together (its particles share a direction) and crumbles along the way.
// Three endings:
//   drift      comes loose slowly and accelerates toward the edges of the screen
//   explosion  bursts out of the form and slows down, fading out far away
//   implosion  comes apart a little and falls toward the center, faster and faster
// "remolino" makes it spin around the view axis and tremble; "partículas" sets the size
// (the larger the particles, the fewer of them). All the motion is computed on the GPU from
// the moment the dust was born: per frame only the clock changes. It is a ring buffer: when
// it fills up, the oldest particles are replaced.

const VERT = /* glsl */ `
  attribute vec3 aDir;      // path of the chunk (shared by its particles)
  attribute vec3 aScatter;  // how far the particle strays from the chunk as it crumbles
  attribute float aT0;
  attribute float aDur;
  attribute float aSeed;
  attribute float aMode;    // 0 drift · 1 explosion · 2 implosion
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uSwirl;
  uniform float uRefDist;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float t = (uTime - aT0) / aDur;
    if (t < 0.0 || t > 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    float e;   // progress along the path
    float c;   // crumbling
    float sz;  // size
    float a;   // opacity
    float spin = 1.0;
    if (aMode < 0.5) {
      e = t * t * (0.4 + 0.6 * t);
      c = t * t;
      sz = 1.0 - 0.45 * t;
      a = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.5, 1.0, t));
    } else if (aMode < 1.5) {
      float u = 1.0 - t;
      e = 1.0 - u * u * u;
      c = 1.0 - u * u;
      sz = mix(1.8, 0.5, sqrt(t));
      a = 1.0 - smoothstep(0.4, 1.0, t);
      spin = 0.6;
    } else {
      e = t * t * t;
      c = sin(3.14159 * t) * (1.0 - 0.5 * t);
      sz = 1.0 - 0.85 * t * t;
      a = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.86, 1.0, t));
      spin = 1.8;
    }
    vec3 p = position + aDir * e + aScatter * c;
    // swirl: spins around the view axis (more the further it has travelled) and trembles
    float ang = uSwirl * 2.6 * spin * e;
    float cs = cos(ang), sn = sin(ang);
    p.xy = mat2(cs, sn, -sn, cs) * p.xy;
    float w = aSeed * 6.2831;
    p += vec3(sin(w + t * 5.0), cos(w * 1.3 + t * 4.0), sin(w * 0.7 - t * 4.5)) * (0.01 + uSwirl * 0.08) * t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = uSize * (0.55 + 0.9 * fract(aSeed * 7.13)) * sz;
    // size in pixels at the form's distance, with a little perspective
    gl_PointSize = size * uPixelRatio * clamp(uRefDist / -mv.z, 0.5, 2.0);
    vAlpha = a * (0.55 + 0.45 * fract(aSeed * 3.7));
    vColor = aColor;
  }
`;

const FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor, smoothstep(0.5, 0.1, d) * vAlpha);
  }
`;

const MODE = { drift: 0, explosion: 1, implosion: 2 };

const _p = new THREE.Vector3();
const _c = new THREE.Vector3();
const _g = new THREE.Vector3();
const _r = new THREE.Vector3();
const fract = (x) => x - Math.floor(x);

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function randomUnit(v) {
  do v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
  while (v.lengthSq() > 1 || v.lengthSq() < 1e-4);
  return v.normalize();
}

// particle size: the 0..100 slider goes from ×¼ to ×4
export const dustSizeFactor = (size) => 2 ** ((size - 50) / 25);

export class Dust {
  constructor({ max = 30000, size = 3 } = {}) {
    this.max = max;
    this.next = 0;
    this.baseSize = size;
    const g = new THREE.BufferGeometry();
    const attr = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.pos = attr('position', 3);
    this.dir = attr('aDir', 3);
    this.scatter = attr('aScatter', 3);
    this.t0 = attr('aT0', 1);
    this.dur = attr('aDur', 1);
    this.seed = attr('aSeed', 1);
    this.mode = attr('aMode', 1);
    this.color = attr('aColor', 3);
    this.t0.array.fill(-1e9); // empty slots: already finished
    this.dur.array.fill(1);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uSize: { value: size },
        uSwirl: { value: 0.25 },
        uRefDist: { value: 4 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    // summary of what is flying, per chunk, for the sound (without walking the particles)
    this.clouds = [];
    this.emitted = []; // chunks released since the last read (takeEmitted)
    this.track = false; // only if someone reads them
  }

  // The chunks released since the last read (they are then forgotten).
  takeEmitted() {
    const list = this.emitted;
    this.emitted = [];
    return list;
  }

  // How much dust is visible right now (particles × their opacity, on screen only) and
  // where it is on average (approximate screen x, -1..1). The sound follows it.
  cloud(now) {
    const t = now / 1000;
    let energy = 0, px = 0, w = 0;
    for (const c of this.clouds) {
      const u = (t - c.t0) / c.dur;
      if (u < 0 || u > 1) continue;
      // the same fade (a) and travel (e) curves as the vertex shader: change them together
      let a, e;
      if (c.mode === 1) {
        a = 1 - smooth(0.4, 1, u);
        e = 1 - (1 - u) ** 3;
      } else if (c.mode === 2) {
        a = smooth(0, 0.08, u) * (1 - smooth(0.86, 1, u));
        e = u * u * u;
      } else {
        a = smooth(0, 0.05, u) * (1 - smooth(0.5, 1, u));
        e = u * u * (0.4 + 0.6 * u);
      }
      const x = c.x0 + c.dx * e;
      const y = c.y0 + c.dy * e;
      if (Math.abs(x) > 1.05 || Math.abs(y) > 1.05) continue; // already off screen
      const k = c.n * a;
      energy += k;
      px += x * k;
      w += k;
    }
    // forget the ones that have finished
    if (this.clouds.length > 64) this.clouds = this.clouds.filter((c) => t < c.t0 + c.dur);
    return { energy, x: w > 0 ? Math.max(-1, Math.min(1, px / w)) : 0 };
  }

  setPixelRatio(r) {
    this.material.uniforms.uPixelRatio.value = r;
  }

  // Releases the dust the form shed in this frame (field.dustFrame).
  // matrix: form to world (the center of the world is the center of the form) ·
  // halfView: half the height of the view at the form's distance · color: THREE.Color
  emit(field, matrix, { now, halfView, color }) {
    const { pts, groups } = field.dustFrame;
    if (!pts.length) return;
    const death = field.death;
    const mode = MODE[death.mode] ?? 0;
    const dur = field.dustMs / 1000;
    // coral bursts and crystal shatters: their dust comes out all at once
    const detach = (field.style === 'coral' || field.style === 'crystal' ? field.breakMs : field.detachMs) / 1000;
    // larger particles, fewer of them (and vice versa), so the dust weighs about the same
    const density = Math.min(3, Math.max(0.12, dustSizeFactor(death.size) ** -1.5));
    const P = this.pos.array, D = this.dir.array, X = this.scatter.array, T = this.t0.array;
    const U = this.dur.array, S = this.seed.array, M = this.mode.array, C = this.color.array;
    const first = this.next;
    let written = 0;
    const halfH = halfView;
    const dist = halfView * 2.3;    // how far the dust travels: far enough to leave the screen
    const halfW = halfH * 1.6;      // half the width of the view, approximately
    for (let q = 0; q < groups.length; q += 3) {
      const groupStart = written;
      const start = groups[q], count = groups[q + 1], key = groups[q + 2];
      // center of the chunk and its direction: outwards, skewed differently for each chunk
      _c.set(0, 0, 0);
      for (let k = start; k < start + count; k++) _c.add(_p.set(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]));
      _c.multiplyScalar(1 / Math.max(1, count)).applyMatrix4(matrix);
      _g.copy(_c);
      _g.z *= 0.4;
      if (_g.lengthSq() < 1e-6) randomUnit(_g);
      _g.normalize();
      _g.x += (fract(key * 127.1) * 2 - 1) * 0.55;
      _g.y += (fract(key * 311.7) * 2 - 1) * 0.55;
      _g.z += (fract(key * 74.7) * 2 - 1) * 0.2;
      _g.normalize();
      for (let k = start; k < start + count; k++) {
        let reps = Math.floor(density);
        if (Math.random() < density - reps) reps++;
        for (let rep = 0; rep < reps; rep++) {
          const i = this.next;
          this.next = (this.next + 1) % this.max;
          written++;
          _p.set(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]).applyMatrix4(matrix);
          if (rep > 0) _p.add(randomUnit(_r).multiplyScalar(0.012));
          P[i * 3] = _p.x; P[i * 3 + 1] = _p.y; P[i * 3 + 2] = _p.z;
          randomUnit(_r);
          let dx, dy, dz, sx, sy, sz, t0, d;
          if (mode === 1) {
            // explosion: the chunk shoots out, bursts and slows down within the view
            const len = dist * 0.42 * (0.75 + Math.random() * 0.5);
            dx = _g.x * len; dy = _g.y * len; dz = _g.z * len;
            const burst = dist * 0.26 * Math.cbrt(Math.random());
            sx = _r.x * burst; sy = _r.y * burst; sz = _r.z * burst;
            t0 = Math.random() * Math.min(detach * 0.15, dur * 0.1);
            d = dur * 0.7 * (0.8 + Math.random() * 0.4);
          } else if (mode === 2) {
            // implosion: toward the center; it puffs up a little first
            const k2 = 0.97 + Math.random() * 0.03;
            dx = -_p.x * k2; dy = -_p.y * k2; dz = -_p.z * k2;
            const rad = Math.max(0.05, _p.length()) * 0.35;
            sx = (_r.x * 0.6 + _g.x * 0.4) * rad; sy = (_r.y * 0.6 + _g.y * 0.4) * rad; sz = (_r.z * 0.6 + _g.z * 0.4) * rad;
            t0 = Math.random() * Math.min(detach * 0.6, dur * 0.4);
            d = dur * (0.8 + Math.random() * 0.4);
          } else {
            // drift: the chunk heads for the edge and crumbles
            const len = dist * (0.9 + Math.random() * 0.2);
            dx = _g.x * len; dy = _g.y * len; dz = _g.z * len;
            sx = _r.x * dist * 0.28; sy = _r.y * dist * 0.28; sz = _r.z * dist * 0.28;
            t0 = Math.random() * Math.min(detach * 0.6, dur * 0.4);
            d = dur * (0.8 + Math.random() * 0.4);
          }
          D[i * 3] = dx; D[i * 3 + 1] = dy; D[i * 3 + 2] = dz;
          X[i * 3] = sx; X[i * 3 + 1] = sy; X[i * 3 + 2] = sz;
          T[i] = now / 1000 + t0;
          U[i] = d;
          S[i] = Math.random();
          M[i] = mode;
          const l = 0.75 + Math.random() * 0.25;
          C[i * 3] = color.r * l; C[i * 3 + 1] = color.g * l; C[i * 3 + 2] = color.b * l;
        }
      }
      // the chunk, summarized for the sound: when, how much and where it is heading on screen
      const n = written - groupStart;
      if (n > 0) {
        const reach = dist * (mode === 1 ? 0.42 : 1);
        const x0 = _c.x / halfW;
        const y0 = _c.y / halfH;
        const dx = mode === 2 ? -x0 : (_g.x * reach) / halfW;
        const dy = mode === 2 ? -y0 : (_g.y * reach) / halfH;
        const meanDur = mode === 1 ? dur * 0.7 : dur;
        const meanDelay = mode === 1 ? Math.min(detach * 0.15, dur * 0.1) / 2 : Math.min(detach * 0.6, dur * 0.4) / 2;
        this.clouds.push({ t0: now / 1000 + meanDelay, dur: meanDur, n, mode, x0, dx, y0, dy });
        if (this.track) this.emitted.push({ count, key, x: Math.max(-1, Math.min(1, x0)) });
      }
    }
    if (!written) return;
    // upload only what changed (the range may wrap around the ring)
    for (const a of [this.pos, this.dir, this.scatter, this.t0, this.dur, this.seed, this.mode, this.color]) {
      a.clearUpdateRanges();
      const s = a.itemSize;
      if (written >= this.max) a.addUpdateRange(0, this.max * s);
      else if (first + written <= this.max) a.addUpdateRange(first * s, written * s);
      else {
        a.addUpdateRange(first * s, (this.max - first) * s);
        a.addUpdateRange(0, (first + written - this.max) * s);
      }
      a.needsUpdate = true;
    }
  }

  // now: clock (ms) · refDist: distance from the camera to the form · death: field.death
  // (size and swirl also change the dust that is already flying)
  update(now, refDist, death) {
    const u = this.material.uniforms;
    u.uTime.value = now / 1000;
    if (refDist) u.uRefDist.value = refDist;
    if (death) {
      u.uSize.value = this.baseSize * dustSizeFactor(death.size);
      u.uSwirl.value = death.swirl / 100;
    }
  }
}
