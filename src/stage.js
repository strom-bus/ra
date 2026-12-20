import * as THREE from 'three';
import { Pyramid } from './pyramid.js';
import { Particles } from './particles.js';
import { Dust } from './dust.js';
import { createViewMaterials } from './form.js';
import { GUIDE_RADIUS, LightGuides, LightRig } from './lights.js';
import { clamp, damp, easeOut, lerp, reducedMotion } from './motion.js';

// Main scene: the pyramid floating, rotating about several axes, with the form inside.
// - drag a light's dot → move that light around the pyramid (takes priority over the other two)
// - drag on a face → draw
// - drag in empty space → rotate (with inertia on release)

const UP = new THREE.Vector3(0, 1, 0);

export class Stage {
  constructor({ container, canvas, field, hooks = {} }) {
    this.container = container;
    this.canvas = canvas;
    this.field = field;
    this.hooks = hooks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    this.camera.position.set(0, 0.05, 5);
    this.rig = new LightRig(this.scene, this.renderer);
    this.guides = new LightGuides();
    this.scene.add(this.guides.group);
    this.hoverLight = -1;
    this.lightDrag = null;

    this.pyramid = new Pyramid();
    this.pyramid.setAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.pyramid.root);
    this.formMaterials = createViewMaterials(this.rig.envMap);
    this.formMaterial = this.formMaterials.blob;
    this.pyramid.group.add(field.createView(this.formMaterials));

    this.particles = new Particles();
    this.pyramid.group.add(this.particles.points);

    // dust from whatever breaks off: it lives in world space and does not rotate with the pyramid
    this.dust = new Dust();
    this.dust.track = true; // the sound listens to what is released (coral branches)
    this.scene.add(this.dust.points);
    this._dustColor = new THREE.Color();
    this._screenV = new THREE.Vector3();

    this._buildCenterMark();
    this._buildCursor();
    this._buildStars();

    // motion
    // rotation: one speed per axis (rad/s). The angles accumulate as XYZ Euler angles, so each
    // axis is a different rotation and together they make the base become a side.
    this.axisSpeeds = new THREE.Vector3(0.1, 0.16, 0.05);
    this.angles = new THREE.Vector3(0.32, 0.55, 0.06);
    this.userQ = new THREE.Quaternion();   // the rotation applied by dragging
    this._euler = new THREE.Euler();
    this.paused = false;
    this.autoFactor = 1;
    this.userOmega = new THREE.Vector3();
    this.dragOmega = new THREE.Vector3();
    this.externalDrag = false;
    this.intro = 0;
    this.introStart = null;

    // pencil
    this.brush = 14;            // px on the face's canvas
    this.pointer = { ndc: new THREE.Vector2(), inside: false, pressure: 0.5, type: 'mouse' };
    this.mode = null;           // 'light' | 'draw' | 'rotate' | null
    this.gestureId = 0;
    this.gesture = null;        // { id, faces:Set }
    this.stroke = null;         // { face, data, lastLocal, lastSplatLocal, lastSplatTime,
                                //   lastTime, speed, splatId, orphans }
    this.hoverFace = null;
    this.locked = false;        // true while clearing

    this.raycaster = new THREE.Raycaster();
    this.faceStates = this.pyramid.faces.map((f) => ({
      index: f.index,
      name: f.name,
      ink: 0,
      activity: 0,
      up: 0,
      facing: 0,
      role: 'side',
      drawing: false,
    }));

    this._tmpQ = new THREE.Quaternion();
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._normalMatrix = new THREE.Matrix3();

    this._bindPointer();
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this.resize();
  }

  // ───────────────────────────── construction

  _buildCenterMark() {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    this.centerMat = new THREE.PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.6, depthWrite: false });
    this.centerMark = new THREE.Points(g, this.centerMat);
    this.centerMark.renderOrder = 6;
    this.pyramid.group.add(this.centerMark);
    this.centerOpacity = 0.6;
  }

  _buildCursor() {
    this.cursorMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    this.cursor = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), this.cursorMat);
    this.cursor.renderOrder = 7;
    this.cursor.visible = false;
    this.pyramid.group.add(this.cursor);
    this.cursorOpacity = 0;
  }

  _buildStars() {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(40 + Math.random() * 60);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
    this.stars = new THREE.Points(g, this.starMat);
    this.scene.add(this.stars);
  }

  // ───────────────────────────── size

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // framing: the pyramid (radius 1, rotating) always fits, with some room to spare
    const fit = 1.14 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.camera.position.z = fit / Math.min(1, this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.particles.material.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.dust.setPixelRatio(this.renderer.getPixelRatio());
  }

  // ───────────────────────────── input

  _bindPointer() {
    const el = this.canvas;
    el.style.touchAction = 'none';

    const setNdc = (e) => {
      const r = el.getBoundingClientRect();
      this.pointer.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.pointer.type = e.pointerType;
      this.pointer.pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    };

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.mode) return;
      setNdc(e);
      this.pointer.inside = true;
      el.setPointerCapture(e.pointerId);
      this.pyramid.group.updateMatrixWorld(true);
      // the lights take priority: they are small targets
      const light = this._pickLight(e);
      if (light >= 0) {
        this.mode = 'light';
        this.lightDrag = { i: light, x: e.clientX, y: e.clientY };
        this.guides.setActive(light);
        this.hooks.onLightDragStart?.(light);
        this._updateCursorStyle();
        return;
      }
      const hit = this.locked ? null : this._raycast();
      if (hit) {
        this.mode = 'draw';
        this.gesture = { id: ++this.gestureId, faces: new Set() };
        this.hooks.onGestureStart?.(this.gesture.id);
      } else {
        this.mode = 'rotate';
        this.beginDrag();
        this.lastPointer = { x: e.clientX, y: e.clientY };
      }
      this._updateCursorStyle();
    });

    el.addEventListener('pointermove', (e) => {
      setNdc(e);
      this.pointer.inside = true;
      if (this.mode === 'light') {
        this._dragLight(e);
        return;
      }
      if (!this.mode) {
        const h = this._pickLight(e);
        if (h !== this.hoverLight) {
          this.hoverLight = h;
          this.guides.setHover(h);
          this._updateCursorStyle();
        }
      }
      if (this.mode === 'rotate') {
        this.dragBy(e.clientX - this.lastPointer.x, e.clientY - this.lastPointer.y);
        this.lastPointer = { x: e.clientX, y: e.clientY };
      }
    });

    const end = (e) => {
      if (!this.mode) return;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (this.mode === 'draw') {
        this._endStroke();
        if (this.gesture.faces.size) this.hooks.onGestureEnd?.(this.gesture.id);
        this.gesture = null;
      } else if (this.mode === 'rotate') {
        this.endDrag();
      } else if (this.mode === 'light') {
        this.guides.setActive(-1);
        this.lightDrag = null;
      }
      this.mode = null;
      this._updateCursorStyle();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => {
      if (this.mode) return;
      this.pointer.inside = false;
      this.hoverLight = -1;
      this.guides.setHover(-1);
    });
  }

  // Is there a light's dot under the cursor? Returns the light's index, or -1.
  // The hit area is larger than the dot, and larger still for a finger.
  _pickLight(e) {
    const r = this.canvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const reach = e.pointerType === 'touch' ? 28 : 16;
    let best = -1;
    let bestD = reach;
    this.guides.items.forEach((it, i) => {
      const v = this._tmpV.copy(it.dot.position).project(this.camera);
      if (v.z > 1) return;
      const d = Math.hypot((v.x * 0.5 + 0.5) * r.width - px, (0.5 - v.y * 0.5) * r.height - py);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  // Dragging a light orbits it around the pyramid: horizontal movement changes the horizontal
  // angle and vertical movement the vertical one, just like the "horizontal" and "vertical"
  // sliders. The gain makes the dot follow the cursor when the light is seen head-on.
  _dragLight(e) {
    const d = this.lightDrag;
    const st = this.lightStates?.[d.i];
    if (!st) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    const h = this.canvas.getBoundingClientRect().height;
    const halfView = this.camera.position.length() * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const radiusPx = (GUIDE_RADIUS / halfView) * (h / 2);
    const k = THREE.MathUtils.radToDeg(1 / radiusPx);
    let az = st.az + dx * k;
    az = ((((az + 180) % 360) + 360) % 360) - 180;
    const el = THREE.MathUtils.clamp(st.el - dy * k, -90, 90);
    this.hooks.onLightDrag?.(d.i, az, el);
  }

  // Rotating by dragging. Used by the main canvas, the form panel and the form window.
  beginDrag() {
    this.userOmega.set(0, 0, 0);
    this.dragOmega.set(0, 0, 0);
    this.lastDragT = performance.now();
  }

  dragBy(dx, dy) {
    const now = performance.now();
    const dt = Math.max(1, now - this.lastDragT) / 1000;
    this.lastDragT = now;
    const len = Math.hypot(dx, dy);
    if (!len) return;
    const angle = len * 0.0062;
    const axis = this._tmpV.set(dy / len, dx / len, 0);
    this._tmpQ.setFromAxisAngle(axis, angle);
    this.userQ.premultiply(this._tmpQ);
    const sample = this._tmpV2.copy(axis).multiplyScalar(angle / dt);
    this.dragOmega.lerp(sample, 0.55);
  }

  // inertia: if the drag was still moving on release, the pyramid keeps rotating and slows down
  // on its own
  endDrag() {
    if (performance.now() - this.lastDragT < 90) this.userOmega.copy(this.dragOmega).clampLength(0, 7);
  }

  // For drags that come from outside the canvas (the form panel, the form window).
  setExternalDrag(active) {
    if (active && !this.externalDrag) this.beginDrag();
    if (!active && this.externalDrag) this.endDrag();
    this.externalDrag = active;
  }

  _raycast() {
    this.raycaster.setFromCamera(this.pointer.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pyramid.inkMeshes, false);
    return hits[0] || null;
  }

  _updateCursorStyle() {
    let c = 'grab';
    if (this.mode === 'rotate' || this.mode === 'light') c = 'grabbing';
    else if (this.hoverLight >= 0) c = 'pointer';
    else if (this.mode === 'draw' || (this.hoverFace !== null && !this.locked)) c = 'crosshair';
    if (this._cursorStyle !== c) {
      this._cursorStyle = c;
      this.canvas.style.cursor = c;
    }
  }

  // ───────────────────────────── state

  setBrush(px) {
    this.brush = px;
  }

  setAxisSpeeds(x, y, z) {
    this.axisSpeeds.set(x, y, z);
  }

  get draggingLight() {
    return this.lightDrag ? this.lightDrag.i : -1;
  }

  setLights(states) {
    this.lightStates = states.map((st) => ({ ...st }));
    this.rig.apply(states);
    this.guides.apply(states);
  }

  // Rotation state for the form window: angles, effective speeds and manual rotation.
  rotationState() {
    const k = this.autoFactor;
    return {
      angles: this.angles.toArray(),
      speeds: [this.axisSpeeds.x * k, this.axisSpeeds.y * k, this.axisSpeeds.z * k],
      user: this.userQ.toArray(),
      t: performance.timeOrigin + performance.now(),
    };
  }

  setPaused(p) {
    this.paused = p;
  }

  // ───────────────────────────── drawing

  _startStroke(face, hit, now) {
    const local = this.pyramid.group.worldToLocal(hit.point.clone());
    const data = this.pyramid.beginStroke(face, this.gesture.id);
    this.hooks.onInk?.({ ink: 'begin', face: face.index, gesture: this.gesture.id });
    this.stroke = {
      face, data, lastLocal: local, lastSplatLocal: null, lastSplatTime: 0, lastTime: now, speed: 0,
      splatId: null,  // the splat that owns the ink being drawn
      orphans: [],    // points drawn before the stroke's first splat
    };
    this.gesture.faces.add(face.index);
    this.hooks.onStrokeStart?.(face.index, this.gesture.id);
  }

  _endStroke() {
    if (!this.stroke) return;
    this.pyramid.endStroke(this.stroke.face, this.stroke.data);
    this.hooks.onInk?.({ ink: 'end' });
    this.hooks.onStrokeEnd?.(this.stroke.face.index);
    this.stroke = null;
  }

  _drawStep(hit, now) {
    const face = this.pyramid.faces[hit.object.userData.faceIndex];
    if (!this.stroke || this.stroke.face !== face) {
      this._endStroke();
      this._startStroke(face, hit, now);
    }
    const s = this.stroke;
    const local = this.pyramid.group.worldToLocal(hit.point.clone());
    const dt = Math.max(1e-3, (now - s.lastTime) / 1000);
    const dist = local.distanceTo(s.lastLocal);
    // speed along the surface (local units / s), smoothed
    s.speed = lerp(s.speed, dist / dt, 0.25);
    s.lastLocal = local;
    s.lastTime = now;

    const pressure = this.pointer.type === 'pen' ? 0.35 + this.pointer.pressure * 1.3 : 1;
    const w = this.brush * pressure;
    const { x, y } = this.pyramid.uvToCanvas(hit.uv);
    const pts = s.data.pts;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) > 1.5) {
      const p = this.pyramid.addPoint(face, s.data, x, y, w);
      if (s.splatId != null) p.sp = s.splatId;
      else s.orphans.push(p);
      this.hooks.onInk?.({ ink: 'pt', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w, sp: p.sp });
      // near an edge: edge → 1 (0 at the center), and neighbor is the face on the other side
      const bc = hit.barycoord;
      let edge = 0;
      let neighbor = -1;
      if (bc) {
        const m = Math.min(bc.x, bc.y, bc.z);
        const k = m === bc.x ? 0 : m === bc.y ? 1 : 2;
        edge = clamp(1 - 3 * m, 0, 1);
        neighbor = face.neighbors?.[k] ?? -1;
      }
      this.hooks.onStrokePoint?.(face.index, {
        u: hit.uv.x,
        v: hit.uv.y,
        speed: s.speed,
        pressure: this.pointer.pressure,
        width: w,
        edge,
        neighbor,
      });
    }

    this._maybeSplat(face, local, w, now);
  }

  // Projection: the stroke point travels toward the center and leaves density in the field.
  // Slow = deeper and thicker. Fast = close to the face and thin.
  _maybeSplat(face, local, w, now) {
    const s = this.stroke;
    const slowness = 1 - clamp(s.speed / 1.4, 0, 1);
    const r = (0.045 + w * 0.0042) * (0.8 + slowness * 0.6);
    const spacing = r * 0.32;
    const since = now - s.lastSplatTime;
    if (s.lastSplatLocal && s.lastSplatLocal.distanceTo(local) < spacing && since < 110) return;

    s.lastSplatLocal = local.clone();
    s.lastSplatTime = now;

    const k = lerp(0.64, 0.3, slowness) + (Math.random() - 0.5) * 0.06;
    const target = local.clone().multiplyScalar(k);
    // a small organic offset, coherent in space
    target.x += Math.sin(local.y * 5.1 + local.z * 2.3) * 0.035;
    target.y += Math.sin(local.z * 4.7 + local.x * 3.1) * 0.035;
    target.z += Math.sin(local.x * 5.3 + local.y * 2.9) * 0.035;

    const reduced = reducedMotion();
    // short flight: the form appears almost together with the stroke (and with its sound)
    const flight = reduced ? 0 : 180 + Math.random() * 80;
    if (!reduced) this.particles.spawn(local, target, now, flight, this.gesture.id);

    const splat = {
      x: target.x, y: target.y, z: target.z,
      r,
      s: 0.55,
      gesture: this.gesture.id,
      delay: flight,
      seed: Math.random(),
      face: face.index,
    };
    this.field.add(splat, now); // assigns splat.id
    s.splatId = splat.id;
    if (s.orphans.length) this.hooks.onInk?.({ ink: 'own', sp: splat.id });
    for (const p of s.orphans) p.sp = splat.id;
    s.orphans.length = 0;
    this.hooks.onSplat?.(splat);
    this.faceStates[face.index].activity = Math.min(1, this.faceStates[face.index].activity + 0.12);
  }

  // ───────────────────────────── lifetime

  // Splats that broke off: their ink fades at the same pace as the form.
  fadeInk(sps, now, dur) {
    const faces = new Set(sps.map((sp) => sp.face));
    const ids = sps.map((sp) => sp.id);
    this.pyramid.fadeInk(ids, faces, now, dur);
    this.hooks.onInk?.({ ink: 'fade', ids, faces: [...faces], dur });
  }

  // Emits this frame's dust, from where each chunk was toward the edges.
  emitDust(field, now) {
    if (!field.dustFrame.pts.length) return;
    const { hue, sat } = field.look;
    this._dustColor.setHSL((((hue % 360) + 360) % 360) / 360, sat, lerp(0.92, 0.62, sat));
    const halfView = this.camera.position.length() * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.pyramid.group.updateMatrixWorld(true);
    this.dust.emit(field, this.pyramid.group.matrixWorld, { now, halfView, color: this._dustColor });
  }

  // a point of the pyramid on screen: x, y from -1 to 1 (used to pan the sound)
  screenOf(x, y, z) {
    this.pyramid.group.updateMatrixWorld();
    const v = this._screenV.set(x, y, z).applyMatrix4(this.pyramid.group.matrixWorld).project(this.camera);
    return { x: Math.max(-1, Math.min(1, v.x)), y: Math.max(-1, Math.min(1, v.y)) };
  }

  // ───────────────────────────── actions

  undo(gestureId) {
    this.pyramid.removeGesture(gestureId);
    this.particles.cancelGesture(gestureId);
  }

  clear(now) {
    this.locked = true;
    this.clearStart = now;
    this.particles.clear();
  }

  // ───────────────────────────── loop

  update(dt, t, now) {
    // intro: the scale goes from 0.94 to 1 with ease-out, never from scale 0
    if (this.introStart === null) this.introStart = now;
    const introT = reducedMotion() ? 1 : clamp((now - this.introStart - 120) / 1200, 0, 1);
    this.intro = easeOut(introT);
    this.pyramid.root.scale.setScalar(lerp(0.94, 1, this.intro));

    // clearing: the faces fade out and come back empty
    let clearFade = 1;
    if (this.locked) {
      const ct = clamp((now - this.clearStart) / 300, 0, 1);
      clearFade = 1 - easeOut(ct);
      if (ct >= 1) {
        this.pyramid.clearAll();
        this.locked = false;
      }
    }

    // automatic rotation, per axis (slows down while drawing and when paused)
    const drawing = this.mode === 'draw';
    const target = this.paused ? 0 : drawing ? 0.35 : 1;
    this.autoFactor = damp(this.autoFactor, target, drawing ? 5 : 2.2, dt);
    this.angles.addScaledVector(this.axisSpeeds, this.autoFactor * dt);

    // manual rotation with inertia
    if (this.mode !== 'rotate' && !this.externalDrag) {
      this.userOmega.multiplyScalar(Math.exp(-1.7 * dt));
      const angle = this.userOmega.length() * dt;
      if (angle > 1e-7) {
        this._tmpQ.setFromAxisAngle(this._tmpV.copy(this.userOmega).normalize(), angle);
        this.userQ.premultiply(this._tmpQ);
      }
    }
    this._euler.set(this.angles.x, this.angles.y, this.angles.z, 'XYZ');
    this.pyramid.group.quaternion.setFromEuler(this._euler).premultiply(this.userQ);
    this.pyramid.root.position.y = Math.sin(t * 0.55) * 0.035;
    this.pyramid.root.position.x = Math.sin(t * 0.31) * 0.015;
    this.stars.rotation.y = t * 0.004;
    this.scene.updateMatrixWorld();

    // pencil
    let hit = null;
    if (this.pointer.inside && !this.locked && (this.mode === 'draw' || (!this.mode && this.hoverLight < 0))) hit = this._raycast();
    if (this.mode === 'draw') {
      if (hit) this._drawStep(hit, now);
      else this._endStroke();
    }
    const hoverIndex = hit ? hit.object.userData.faceIndex : null;
    if (hoverIndex !== this.hoverFace) {
      this.hoverFace = hoverIndex;
      this._updateCursorStyle();
    }
    this._updateCursor(hit, dt);

    // face states (for the interface and the sound)
    this._normalMatrix.getNormalMatrix(this.pyramid.group.matrixWorld);
    const toCam = this._tmpV;
    for (const face of this.pyramid.faces) {
      const st = this.faceStates[face.index];
      const nWorld = this._tmpV2.copy(face.normal).applyMatrix3(this._normalMatrix).normalize();
      const cWorld = face.center.clone().applyMatrix4(this.pyramid.group.matrixWorld);
      toCam.subVectors(this.camera.position, cWorld).normalize();
      st.up = nWorld.dot(UP);
      st.facing = nWorld.dot(toCam);
      st.role = st.up < -0.55 ? 'bottom' : st.up > 0.55 ? 'top' : 'side';
      st.ink = this.pyramid.ink(face);
      st.drawing = drawing && this.stroke?.face === face;
      st.activity = damp(st.activity, 0, 2.5, dt);

      const hl = st.drawing ? 1 : hoverIndex === face.index && !this.mode ? 0.55 : 0;
      face.highlight = damp(face.highlight, hl, 14, dt);
    }
    this.pyramid.applyVisibility(this.intro);
    if (clearFade < 1) {
      for (const f of this.pyramid.faces) {
        f.inkMat.opacity *= clearFade;
        f.inkBackMat.opacity *= clearFade;
      }
    }

    const formVisible = !this.field.bounds.empty || this.field.pending.length > 0;
    this.centerOpacity = damp(this.centerOpacity, formVisible ? 0 : 0.6, 6, dt);
    this.centerMat.opacity = this.centerOpacity * this.intro;
    this.starMat.opacity = 0.55 * this.intro;
    this.guides.update(dt);
    if (this.intro < 1 || this._guidesIntro !== 1) {
      this.guides.setVisibility(this.intro);
      this._guidesIntro = this.intro;
    }

    this.particles.update(now);
    this.dust.update(now, this.camera.position.length(), this.field.death);
    this.pyramid.updateInk(now);
  }

  _updateCursor(hit, dt) {
    const show = hit && !this.locked && this.mode !== 'rotate';
    if (show) {
      const local = this.pyramid.group.worldToLocal(hit.point.clone());
      const face = this.pyramid.faces[hit.object.userData.faceIndex];
      this.cursor.position.copy(local).addScaledVector(face.normal, 0.004);
      this.cursor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face.normal);
      const pressure = this.pointer.type === 'pen' ? 0.35 + this.pointer.pressure * 1.3 : 1;
      const radius = (this.brush * pressure) / 2 / this.pyramid.pxPerUnit;
      this.cursor.scale.setScalar(Math.max(radius * 1.25, 0.012));
      this.cursor.visible = true;
    }
    // appears quickly, fades out a little more slowly
    this.cursorOpacity = damp(this.cursorOpacity, show ? (this.mode === 'draw' ? 0.35 : 0.7) : 0, show ? 22 : 10, dt);
    this.cursorMat.opacity = this.cursorOpacity;
    if (this.cursorOpacity < 0.01 && !show) this.cursor.visible = false;
  }

  render() {
    this.rig.prepare();
    this.renderer.render(this.scene, this.camera);
  }
}
