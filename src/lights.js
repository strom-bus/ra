import * as THREE from 'three';
import { damp } from './motion.js';

// Two spotlights that light the 3D form. Each one moves on its own arc (a circle through the
// poles, rotated by its horizontal angle) and its vertical angle moves it along that arc.
// With the default values the two arcs sit at 90° to each other: together they draw a
// minimal sphere around the pyramid.

export const GUIDE_RADIUS = 1.06; // just outside the vertices (circumradius 1)
const MAX_INTENSITY = 3;

// orbit: speed around the pyramid · arc: speed along its arc (-100..100)
export const LIGHT_DEFAULTS = [
  { hue: 40, sat: 0, intensity: 65, az: 35, el: 35, orbit: 20, arc: 0 },   // light A: key
  { hue: 210, sat: 0, intensity: 30, az: -55, el: 8, orbit: 20, arc: 25 }, // light B: fill
];
export const LIGHT_MAX_SPEED = 36; // degrees per second at speed 100

// Advances a light in time. The orbit rotates its arc around the vertical axis; the arc
// carries it along its own circle, over the poles: on crossing a pole it continues down the
// other side (the same arc, with the horizontal angle turned 180°) and its vertical
// direction flips. vdir holds that direction. Returns null if the light is not moving.
export function advanceLight(st, vdir, dt) {
  const vo = (st.orbit / 100) * LIGHT_MAX_SPEED;
  const va = (st.arc / 100) * LIGHT_MAX_SPEED;
  if (!vo && !va) return null;
  let az = st.az + vo * dt;
  let el = st.el + va * vdir * dt;
  if (el > 90) {
    el = 180 - el;
    az += 180;
    vdir = -vdir;
  } else if (el < -90) {
    el = -180 - el;
    az += 180;
    vdir = -vdir;
  }
  az = ((((az + 180) % 360) + 360) % 360) - 180;
  return { az, el, vdir };
}

// Direction from the center toward the light. az: 0° = front (toward the camera), + to the right.
export function lightDirection(az, el, target = new THREE.Vector3()) {
  const a = THREE.MathUtils.degToRad(az);
  const e = THREE.MathUtils.degToRad(el);
  return target.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
}

export function lightColor(state, target = new THREE.Color()) {
  return target.setHSL(state.hue / 360, state.sat, 1 - 0.5 * state.sat);
}

// Lighting for one scene: only the two spotlights. There is no ambient light and no white
// backlight: whatever faces neither light stays black.
// The reflections (envMap) also come from the spotlights: a black environment with two
// spots, each in the color of its light, regenerated when they change. This way the metal
// and the coral reflect those lights and not a white room.
export class LightRig {
  constructor(scene, renderer, distance = 5) {
    this.distance = distance;
    this.spots = [0, 1].map(() => new THREE.DirectionalLight(0xffffff, 1));
    scene.add(...this.spots);
    this.env = new LightEnvironment(renderer);
    this.envMap = this.env.texture;
    this.apply(LIGHT_DEFAULTS);
    this.env.render();
  }

  apply(states) {
    states.forEach((st, i) => {
      const light = this.spots[i];
      lightDirection(st.az, st.el, light.position).multiplyScalar(this.distance);
      lightColor(st, light.color);
      light.intensity = (st.intensity / 100) * MAX_INTENSITY;
    });
    this.env.apply(states);
  }

  // call just before drawing: regenerates the reflections at most once per frame
  prepare() {
    this.env.render();
  }
}

const ENV_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const ENV_FRAGMENT = /* glsl */ `
uniform vec3 uDir[2];
uniform vec3 uCol[2];
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float k = dot(d, uDir[i]);
    float core = smoothstep(0.935, 0.97, k);      // the spot: a disc of about 18° radius
    float halo = pow(max(k, 0.0), 6.0);           // its glow
    float wash = pow(max(k, 0.0), 1.5);           // light washing that side (the other stays black)
    c += uCol[i] * (core * 2.6 + halo * 0.4 + wash * 0.16);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const COS_2DEG = Math.cos(THREE.MathUtils.degToRad(2));

class LightEnvironment {
  constructor(renderer) {
    this.renderer = renderer;
    this.uniforms = {
      uDir: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uCol: { value: [new THREE.Color(), new THREE.Color()] },
    };
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(10, 48, 24),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: ENV_VERTEX,
        fragmentShader: ENV_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
      })
    ));
    this.cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.camera = new THREE.CubeCamera(0.1, 100, this.cube);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.camera.update(renderer, this.scene);
    this.target = this.pmrem.fromCubemap(this.cube.texture);
    this.texture = this.target.texture; // always the same texture: the materials do not change
    this.dirty = false;
    this.shown = null;
    this.renderedAt = -Infinity;
  }

  apply(states) {
    states.forEach((st, i) => {
      lightDirection(st.az, st.el, this.uniforms.uDir.value[i]);
      lightColor(st, this.uniforms.uCol.value[i]).multiplyScalar(st.intensity / 100);
    });
    this.dirty = true;
  }

  // While the lights are moving there is no need to redo the reflections every frame: they
  // are redone at once if something changed a lot (more than 2°, or the color) and
  // otherwise at most every 120 ms. Once the lights stop, the reflections end up exact.
  render(now = performance.now()) {
    if (!this.dirty) return;
    const shown = this.shown;
    let urgent = !shown;
    if (shown) {
      for (let i = 0; i < 2 && !urgent; i++) {
        if (this.uniforms.uDir.value[i].dot(shown.dir[i]) < COS_2DEG) urgent = true;
        const a = this.uniforms.uCol.value[i];
        const b = shown.col[i];
        if (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.01) urgent = true;
      }
    }
    if (!urgent && now - this.renderedAt < 120) return;
    this.dirty = false;
    this.renderedAt = now;
    this.shown = {
      dir: this.uniforms.uDir.value.map((v) => v.clone()),
      col: this.uniforms.uCol.value.map((c) => c.clone()),
    };
    this.camera.update(this.renderer, this.scene);
    this.pmrem.fromCubemap(this.cube.texture, this.target);
  }
}

// Texture of a disc (or a ring) with a soft edge, so that the points are round.
function discTexture(ring = false) {
  const n = 64;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  g.beginPath();
  if (ring) {
    g.arc(n / 2, n / 2, n / 2 - 4, 0, Math.PI * 2);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
  } else {
    g.arc(n / 2, n / 2, n / 2 - 2, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DOT_SIZE = 11;
const DOT_SIZE_HOT = 15;
const RING_SIZE = 30;

// Guides for the lights: for each light, an arc, a dot where the light is and a faint beam
// from the dot to the center. They are created by the control screen and by the form views
// (formView.js, which shows them from layer 1 up). On the control screen the dot can be
// dragged (see Stage): hovering over it shows a ring and that light's arc is drawn a little
// stronger.
export class LightGuides {
  constructor() {
    this.group = new THREE.Group();
    const disc = discTexture();
    const ring = discTexture(true);
    this.items = [0, 1].map(() => {
      const n = 160;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(t) * GUIDE_RADIUS, Math.sin(t) * GUIDE_RADIUS, 0));
      }
      const arcMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false });
      const arc = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), arcMat);
      arc.renderOrder = 8;

      const point = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
      const dotMat = new THREE.PointsMaterial({ color: 0xffffff, map: disc, size: DOT_SIZE, sizeAttenuation: false, transparent: true, opacity: 0.95, depthWrite: false });
      const dot = new THREE.Points(point(), dotMat);
      dot.renderOrder = 9;

      const ringMat = new THREE.PointsMaterial({ color: 0xffffff, map: ring, size: RING_SIZE, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
      const halo = new THREE.Points(point(), ringMat);
      halo.renderOrder = 9;

      // faint beam toward the center: shows where the spotlight is pointing
      const beamMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false });
      const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), beamMat);
      beam.renderOrder = 8;

      this.group.add(arc, beam, dot, halo);
      return { arc, arcMat, dot, dotMat, halo, ringMat, beam, beamMat, hot: 0 };
    });
    this.hover = -1;
    this.active = -1;
    this.visibility = 1;
    this.apply(LIGHT_DEFAULTS);
  }

  apply(states) {
    const dir = new THREE.Vector3();
    const white = new THREE.Color(0xffffff);
    states.forEach((st, i) => {
      const it = this.items[i];
      // the arc is the vertical circle that contains the light's horizontal direction
      it.arc.rotation.set(0, THREE.MathUtils.degToRad(st.az) - Math.PI / 2, 0);
      lightDirection(st.az, st.el, dir).multiplyScalar(GUIDE_RADIUS);
      it.dot.position.copy(dir);
      it.halo.position.copy(dir);
      const pos = it.beam.geometry.getAttribute('position');
      pos.setXYZ(1, dir.x, dir.y, dir.z);
      pos.needsUpdate = true;
      const c = lightColor(st);
      it.dotMat.color.copy(c);
      it.ringMat.color.copy(c).lerp(white, 0.4);
      it.arcMat.color.copy(c).lerp(white, 0.5);
      it.beamMat.color.copy(c);
      it.intensity = st.intensity / 100;
    });
    this._paint();
  }

  // the light under the cursor (-1: none) and the one being dragged
  setHover(i) {
    this.hover = i;
  }

  setActive(i) {
    this.active = i;
  }

  setVisibility(v) {
    this.visibility = v;
    this._paint();
  }

  // animates the "hot" state (hover or drag): fast on the way in, gentler on the way out
  update(dt) {
    let moving = false;
    this.items.forEach((it, i) => {
      const target = i === this.active ? 1 : i === this.hover && this.active < 0 ? 0.75 : 0;
      const next = damp(it.hot, target, target > it.hot ? 26 : 12, dt);
      if (Math.abs(next - it.hot) > 1e-4) moving = true;
      it.hot = Math.abs(next - target) < 1e-3 ? target : next;
    });
    if (moving) this._paint();
  }

  _paint() {
    for (const it of this.items) {
      const on = 0.35 + 0.65 * Math.min(1, (it.intensity ?? 1) * 1.6); // a light that is off is fainter
      const hot = it.hot;
      it.arcMat.opacity = (0.14 + 0.26 * hot) * this.visibility;
      it.dotMat.opacity = Math.max(0.95 * on, hot) * this.visibility;
      it.dotMat.size = DOT_SIZE + (DOT_SIZE_HOT - DOT_SIZE) * hot;
      // the ring grows from 0.8, never from zero
      it.ringMat.size = RING_SIZE * (0.8 + 0.2 * hot);
      it.ringMat.opacity = 0.55 * hot * this.visibility;
      it.halo.visible = hot > 0.001;
      it.beamMat.opacity = (0.08 + 0.12 * hot) * on * this.visibility;
    }
  }
}
