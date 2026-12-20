import * as THREE from 'three';
import { easeInOut } from './motion.js';

// Particles that travel from the stroke on the face to its point in the interior.
// They make the projection visible: when they arrive, the splat starts growing in the form.

const VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  uniform float uPixelRatio;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (4.0 / -mv.z);
    vAlpha = aAlpha;
  }
`;

const FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.15, d) * vAlpha;
    gl_FragColor = vec4(vec3(1.0), a);
  }
`;

export class Particles {
  constructor(max = 3000) {
    this.max = max;
    this.items = [];
    this.positions = new Float32Array(max * 3);
    this.alphas = new Float32Array(max);
    this.sizes = new Float32Array(max);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geometry = g;

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uPixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  spawn(from, to, now, duration, gesture) {
    if (this.items.length >= this.max) this.items.shift();
    // a slight curvature so that they do not travel in a perfectly straight line
    const mid = from.clone().lerp(to, 0.5);
    mid.addScaledVector(from.clone().normalize(), 0.06 * (Math.random() - 0.3));
    this.items.push({ from: from.clone(), mid, to: to.clone(), t0: now, duration, gesture, size: 1.6 + Math.random() * 1.4 });
  }

  cancelGesture(gesture) {
    this.items = this.items.filter((p) => p.gesture !== gesture);
  }

  clear() {
    this.items = [];
  }

  update(now) {
    const { positions, alphas, sizes } = this;
    let n = 0;
    const keep = [];
    for (const p of this.items) {
      const raw = (now - p.t0) / p.duration;
      if (raw >= 1) continue;
      keep.push(p);
      if (raw < 0) continue;
      const t = easeInOut(raw);
      // quadratic Bézier from → mid → to
      const u = 1 - t;
      const a = u * u, b = 2 * u * t, c = t * t;
      positions[n * 3] = a * p.from.x + b * p.mid.x + c * p.to.x;
      positions[n * 3 + 1] = a * p.from.y + b * p.mid.y + c * p.to.y;
      positions[n * 3 + 2] = a * p.from.z + b * p.mid.z + c * p.to.z;
      // appears quickly, fades out on arrival
      alphas[n] = Math.min(1, raw * 8) * (1 - raw * raw) * 0.9;
      sizes[n] = p.size * (1 - raw * 0.5);
      n++;
    }
    this.items = keep;
    const g = this.geometry;
    g.setDrawRange(0, n);
    for (const name of ['position', 'aAlpha', 'aSize']) {
      const attr = g.getAttribute(name);
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
