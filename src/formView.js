import * as THREE from 'three';
import { createViewMaterials } from './form.js';
import { GUIDE_RADIUS, LightGuides, LightRig } from './lights.js';
import { Dust } from './dust.js';
import { createPyramidFrame } from './pyramid.js';
import { damp } from './motion.js';

const GUIDES_S = 0.45; // guides transition (s)
const INK_S = 0.3;     // strokes fade-in (s)
const ZOOM = 1.08;     // how close it gets to the form during a violent stroke (subtle)
// kick: a fast stroke pushes the form, subtly, in the direction it is going. Critically damped
// springs: the form starts at rest, speeds up, slows down and arrives without bouncing (and
// returns the same way)
const KICK_ROT = 0.08;   // maximum rotation (rad, ~4.5°)
const KICK_SHIFT = 0.03; // maximum shift (fraction of half the screen)
const ROT_SPRING = { k: 49, c: 14 };   // ω 7: halfway there in about 0.2 s
const SHIFT_SPRING = { k: 25, c: 10 }; // ω 5: looser
const ZOOM_IN = { k: 30, c: 11 };      // the zoom also accelerates on the way in
const ZOOM_OUT = { k: 5, c: 4.5 };     // and returns slowly
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Form-only view: the same form that grows inside the pyramid, without the pyramid.
// Layers (S and W keys): 0 the form alone · 1 also the pyramid, the light arcs and the
// lights (the framing moves from the form to the whole pyramid) · 2 also the strokes.
// Zoom (0..1, setZoom): while the stroke sounds violent the view moves closer to the form; it
// accelerates on the way in and eases back once the violence passes. Kick (setKick): the
// stroke's direction on screen, only when the stroke is fast; the form rotates and shifts a
// little that way, accelerating and without bouncing. It is applied on top of the shared
// orientation: when the kick lets go, the form returns to it.
// The rotation is shared: the orientation comes from outside (it is the pyramid's), and
// dragging here rotates the same thing as on the control screen.
// It frames itself: it follows the form's center and size, with damping.

export class FormView {
  // inkTextures: the canvases of the four faces (for the strokes layer)
  constructor({ container, canvas, field, getOrientation, onDrag, inkTextures = null }) {
    this.container = container;
    this.canvas = canvas;
    this.field = field;
    this.getOrientation = getOrientation;
    this.onDrag = onDrag || {};

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
    this.camera.position.set(0, 0, 3);
    this.rig = new LightRig(this.scene, this.renderer);

    this.materials = createViewMaterials(this.rig.envMap);
    this.material = this.materials.blob;
    this.pivot = new THREE.Group();
    // the form arrives in pyramid coordinates; this node recenters it
    this.mesh = new THREE.Group();
    this.mesh.add(field.createView(this.materials));
    this.pivot.add(this.mesh);
    this.scene.add(this.pivot);

    // guides: the pyramid rotates with the form; the light arcs do not rotate
    this.frame = createPyramidFrame(inkTextures);
    this.mesh.add(this.frame.group);
    this.guides = new LightGuides();
    this.guides.setVisibility(0);
    this.guides.group.visible = false;
    this.scene.add(this.guides.group);
    this.level = 0;
    this.guidesOn = false;
    this.guidesT = 0; // linear progress of the transition (0 hidden … 1 visible)
    this.inkT = 0;
    this.zoom = 0;
    this.zoomK = 0; // 0 normal framing … 1 close to the form
    this.kick = { x: 0, y: 0 };
    this._zoomV = 0;
    this._rot = { x: 0, y: 0, vx: 0, vy: 0 };
    this._shift = { x: 0, y: 0, vx: 0, vy: 0 };
    this._kickQ = new THREE.Quaternion();
    this._kickE = new THREE.Euler();

    // dust from whatever breaks off (in world space: it does not rotate with the form)
    this.dust = new Dust({ size: 2.2 });
    this.scene.add(this.dust.points);
    this._dustColor = new THREE.Color();

    this.formCenter = new THREE.Vector3(); // framing of the form alone
    this.formDistance = 3;
    this.center = new THREE.Vector3();     // final framing (form or pyramid)
    this.distance = 3;

    this._bindPointer();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.dust.setPixelRatio(this.renderer.getPixelRatio());
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setLights(states) {
    this.rig.apply(states);
    this.guides.apply(states);
  }

  // breathing of the organic surface: pulse is the sound level (0..1) and amount scales
  // the whole movement (0 = still, 1 = full)
  setBreath(pulse, amount) {
    const u = this.material.userData.uniforms;
    u.uPulse.value = pulse;
    u.uBreath.value = amount;
  }

  // layer 0, 1 or 2 (see above)
  setLevel(level) {
    this.level = level;
    this.guidesOn = level >= 1;
    this.container.classList.toggle('has-guides', this.guidesOn);
  }

  setZoom(k) {
    this.zoom = k;
  }

  // x, y: the stroke's direction on screen (y points up) times its violence, -1..1
  setKick(x, y) {
    this.kick.x = x;
    this.kick.y = y;
  }

  // damped spring toward the kick (semi-implicit; stable with slow frames)
  _spring(s, { k, c }, dt) {
    for (const [p, v, target] of [['x', 'vx', this.kick.x], ['y', 'vy', this.kick.y]]) {
      s[v] += ((target - s[p]) * k - s[v] * c) * dt;
      s[p] += s[v] * dt;
    }
  }

  // camera distance at which a sphere of that radius fits in view
  _fit(radius) {
    const fov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitH = radius / Math.sin(fov);
    const fitW = radius / Math.sin(Math.atan(Math.tan(fov) * this.camera.aspect));
    return Math.max(fitH, fitW) * 1.12;
  }

  _bindPointer() {
    const el = this.canvas;
    el.style.touchAction = 'none';
    el.style.cursor = 'grab';
    let last = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      last = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
      this.onDrag.start?.();
    });
    el.addEventListener('pointermove', (e) => {
      if (!last) return;
      this.onDrag.move?.(e.clientX - last.x, e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY };
    });
    const end = (e) => {
      if (!last) return;
      last = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      el.style.cursor = 'grab';
      this.onDrag.end?.();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  update(dt, t) {
    const q = this.getOrientation?.();
    if (q) this.pivot.quaternion.copy(q);
    // kick: on top of the shared orientation (in screen axes)
    const sdt = Math.min(0.05, Math.max(0, dt));
    this._spring(this._rot, ROT_SPRING, sdt);
    this._spring(this._shift, SHIFT_SPRING, sdt);
    if (Math.abs(this._rot.x) + Math.abs(this._rot.y) > 1e-4) {
      // to the right: the front turns right (Y axis); upward: it tilts up (X axis)
      this._kickE.set(-this._rot.y * KICK_ROT, this._rot.x * KICK_ROT, 0);
      this.pivot.quaternion.premultiply(this._kickQ.setFromEuler(this._kickE));
    }

    // framing of the form, damped
    const b = this.field.bounds;
    if (!b.empty) {
      const target = b.center;
      this.formCenter.x = damp(this.formCenter.x, target.x, 3, dt);
      this.formCenter.y = damp(this.formCenter.y, target.y, 3, dt);
      this.formCenter.z = damp(this.formCenter.z, target.z, 3, dt);
      this.formDistance = damp(this.formDistance, this._fit(Math.max(b.radius, 0.12)), 2.4, dt);
    }

    // guides: the framing slides from the form to the pyramid (and back)
    const step = Math.max(0, dt) / GUIDES_S;
    this.guidesT = this.guidesOn ? Math.min(1, this.guidesT + step) : Math.max(0, this.guidesT - step);
    const g = easeInOut(this.guidesT);
    this.center.copy(this.formCenter).multiplyScalar(1 - g); // the pyramid's center is the origin
    this.distance = this.formDistance + (this._fit(GUIDE_RADIUS * 1.06) - this.formDistance) * g;
    this.frame.setOpacity(g);
    if (Math.abs(this.guides.visibility - g) > 1e-4) this.guides.setVisibility(g);
    this.guides.group.visible = g > 0.001;
    const inkStep = Math.max(0, dt) / INK_S;
    this.inkT = this.level >= 2 ? Math.min(1, this.inkT + inkStep) : Math.max(0, this.inkT - inkStep);
    this.frame.setInkOpacity(this.inkT * (2 - this.inkT)); // ease-out
    // zoom in on the form (only when there is a form)
    const zoomTarget = b.empty ? 0 : this.zoom;
    const { k, c } = zoomTarget > this.zoomK ? ZOOM_IN : ZOOM_OUT;
    this._zoomV += ((zoomTarget - this.zoomK) * k - this._zoomV * c) * sdt;
    this.zoomK += this._zoomV * sdt;
    if (this.zoomK <= 0 || this.zoomK >= 1) {
      this.zoomK = Math.max(0, Math.min(1, this.zoomK));
      this._zoomV = 0;
    }
    if (this.zoomK > 1e-4) {
      const z = this.zoomK;
      this.center.lerp(this.formCenter, z);
      this.distance += (this.formDistance / ZOOM - this.distance) * z;
    }

    // the pivot rotates around the framing center (the form's, or the pyramid's with guides on)
    this.mesh.position.copy(this.center).negate();
    // the light arcs surround the pyramid's center, wherever it is on screen
    this.guides.group.position.copy(this.mesh.position).applyQuaternion(this.pivot.quaternion);
    // the kick's shift: the camera moves the opposite way (so the form moves toward the stroke)
    const half = this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const sx = -this._shift.x * KICK_SHIFT * half * this.camera.aspect;
    const sy = -this._shift.y * KICK_SHIFT * half;
    this.camera.position.set(sx, sy, this.distance);
    this.camera.lookAt(sx, sy, 0);

    this.material.userData.uniforms.uTime.value = t;

    // dust from whatever broke off in this frame
    const now = t * 1000;
    if (this.field.dustFrame.pts.length) {
      const { hue, sat } = this.field.look;
      this._dustColor.setHSL((((hue % 360) + 360) % 360) / 360, sat, 0.92 - 0.3 * sat);
      this.pivot.updateMatrixWorld(true);
      this.dust.emit(this.field, this.mesh.matrixWorld, { now, halfView: half, color: this._dustColor });
    }
    this.dust.update(now, this.distance, this.field.death);
  }

  render() {
    this.rig.prepare();
    this.renderer.render(this.scene, this.camera);
  }
}
