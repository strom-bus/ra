import * as THREE from 'three';
import { createViewMaterials } from './form.js';
import { GUIDE_RADIUS, LightGuides, LightRig } from './lights.js';
import { Dust } from './dust.js';
import { createPyramidFrame } from './pyramid.js';
import { damp } from './motion.js';

const GUIDES_S = 0.45; // transición de las guías (s)
const INK_S = 0.3;     // aparición de los trazos (s)
const ZOOM = 1.08;     // cuánto se acerca a la forma con el trazo violento (sutil)
// sacudón: el trazo rápido empuja la forma, sutil, hacia donde va. Resortes con amortiguación
// crítica: arranca quieta, acelera, frena y llega sin rebotar (y vuelve igual)
const KICK_ROT = 0.08;   // giro máximo (rad, ~4.5°)
const KICK_SHIFT = 0.03; // desplazamiento máximo (fracción de media pantalla)
const ROT_SPRING = { k: 49, c: 14 };   // ω 7: a la mitad en ~0.24 s
const SHIFT_SPRING = { k: 25, c: 10 }; // ω 5: más suelto
const ZOOM_IN = { k: 30, c: 11 };      // el zoom también acelera al entrar
const ZOOM_OUT = { k: 5, c: 4.5 };     // y vuelve lento
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Vista solo-forma: la misma forma que crece dentro de la pirámide, sin la pirámide.
// Capas (teclas S y W): 0 solo la forma · 1 también la pirámide, los arcos de las luces
// y las luces (el encuadre pasa de la forma a la pirámide entera) · 2 también los trazos.
// Zoom (0..1, setZoom): mientras el trazo suena violento se acerca a la forma; entra
// acelerando y vuelve suave cuando pasa. Sacudón (setKick): la dirección del trazo en la
// pantalla, sólo si es rápido; la forma gira y se desplaza un poco hacia allí, acelerando
// y sin rebote. Va encima de la orientación compartida: al soltar, vuelve a ella.
// El giro es compartido: la orientación viene de fuera (la de la pirámide), y al
// arrastrar aquí se gira lo mismo que en la pantalla de control.
// Se encuadra sola: sigue el centro y el tamaño de la forma con amortiguación.

export class FormView {
  // inkTextures: los lienzos de las cuatro caras (para la capa de los trazos)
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
    // la forma llega en coordenadas de la pirámide; este nodo la recentra
    this.mesh = new THREE.Group();
    this.mesh.add(field.createView(this.materials));
    this.pivot.add(this.mesh);
    this.scene.add(this.pivot);

    // guías: la pirámide gira con la forma; los arcos de las luces no giran
    this.frame = createPyramidFrame(inkTextures);
    this.mesh.add(this.frame.group);
    this.guides = new LightGuides();
    this.guides.setVisibility(0);
    this.guides.group.visible = false;
    this.scene.add(this.guides.group);
    this.level = 0;
    this.guidesOn = false;
    this.guidesT = 0; // avance lineal de la transición (0 ocultas … 1 visibles)
    this.inkT = 0;
    this.zoom = 0;
    this.zoomK = 0; // 0 encuadre normal … 1 cerca de la forma
    this.kick = { x: 0, y: 0 };
    this._zoomV = 0;
    this._rot = { x: 0, y: 0, vx: 0, vy: 0 };
    this._shift = { x: 0, y: 0, vx: 0, vy: 0 };
    this._kickQ = new THREE.Quaternion();
    this._kickE = new THREE.Euler();

    // polvo de lo que se desprende (en el mundo: no gira con la forma)
    this.dust = new Dust({ size: 2.2 });
    this.scene.add(this.dust.points);
    this._dustColor = new THREE.Color();

    this.formCenter = new THREE.Vector3(); // encuadre de la forma sola
    this.formDistance = 3;
    this.center = new THREE.Vector3();     // encuadre final (forma o pirámide)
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

  // capa 0, 1 o 2 (ver arriba)
  setLevel(level) {
    this.level = level;
    this.guidesOn = level >= 1;
    this.container.classList.toggle('has-guides', this.guidesOn);
  }

  setZoom(k) {
    this.zoom = k;
  }

  // x, y: dirección del trazo en la pantalla (y hacia arriba) por su violencia, -1..1
  setKick(x, y) {
    this.kick.x = x;
    this.kick.y = y;
  }

  // resorte amortiguado hacia el sacudón (semi-implícito; estable con cuadros lentos)
  _spring(s, { k, c }, dt) {
    for (const [p, v, target] of [['x', 'vx', this.kick.x], ['y', 'vy', this.kick.y]]) {
      s[v] += ((target - s[p]) * k - s[v] * c) * dt;
      s[p] += s[v] * dt;
    }
  }

  // distancia de cámara para que entre una esfera de ese radio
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
    // sacudón: encima de la orientación compartida (en ejes de la pantalla)
    const sdt = Math.min(0.05, Math.max(0, dt));
    this._spring(this._rot, ROT_SPRING, sdt);
    this._spring(this._shift, SHIFT_SPRING, sdt);
    if (Math.abs(this._rot.x) + Math.abs(this._rot.y) > 1e-4) {
      // hacia la derecha: el frente gira a la derecha (eje Y); hacia arriba: sube (eje X)
      this._kickE.set(-this._rot.y * KICK_ROT, this._rot.x * KICK_ROT, 0);
      this.pivot.quaternion.premultiply(this._kickQ.setFromEuler(this._kickE));
    }

    // encuadre de la forma, amortiguado
    const b = this.field.bounds;
    if (!b.empty) {
      const target = b.center;
      this.formCenter.x = damp(this.formCenter.x, target.x, 3, dt);
      this.formCenter.y = damp(this.formCenter.y, target.y, 3, dt);
      this.formCenter.z = damp(this.formCenter.z, target.z, 3, dt);
      this.formDistance = damp(this.formDistance, this._fit(Math.max(b.radius, 0.12)), 2.4, dt);
    }

    // guías: el encuadre se desliza de la forma a la pirámide (y vuelve)
    const step = Math.max(0, dt) / GUIDES_S;
    this.guidesT = this.guidesOn ? Math.min(1, this.guidesT + step) : Math.max(0, this.guidesT - step);
    const g = easeInOut(this.guidesT);
    this.center.copy(this.formCenter).multiplyScalar(1 - g); // el centro de la pirámide es el origen
    this.distance = this.formDistance + (this._fit(GUIDE_RADIUS * 1.06) - this.formDistance) * g;
    this.frame.setOpacity(g);
    const inkStep = Math.max(0, dt) / INK_S;
    this.inkT = this.level >= 2 ? Math.min(1, this.inkT + inkStep) : Math.max(0, this.inkT - inkStep);
    this.frame.setInkOpacity(this.inkT * (2 - this.inkT)); // ease-out
    // zoom a la forma (solo si hay forma)
    const zoomTarget = b.empty ? 0 : this.zoom;
    {
      const { k, c } = zoomTarget > this.zoomK ? ZOOM_IN : ZOOM_OUT;
      this._zoomV += ((zoomTarget - this.zoomK) * k - this._zoomV * c) * sdt;
      this.zoomK += this._zoomV * sdt;
      if (this.zoomK <= 0 || this.zoomK >= 1) {
        this.zoomK = Math.max(0, Math.min(1, this.zoomK));
        this._zoomV = 0;
      }
    }
    if (this.zoomK > 1e-4) {
      const z = this.zoomK;
      this.center.lerp(this.formCenter, z);
      this.distance += (this.formDistance / ZOOM - this.distance) * z;
    }
    if (Math.abs(this.guides.visibility - g) > 1e-4) this.guides.setVisibility(g);
    this.guides.group.visible = g > 0.001;

    this.mesh.position.copy(this.center).negate(); // el pivote gira alrededor del centro de la forma
    // los arcos de las luces rodean el centro de la pirámide, esté donde esté en pantalla
    this.guides.group.position.copy(this.mesh.position).applyQuaternion(this.pivot.quaternion);
    // el desplazamiento del sacudón: la cámara se corre al revés (la forma va hacia el trazo)
    const half = this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const sx = -this._shift.x * KICK_SHIFT * half * this.camera.aspect;
    const sy = -this._shift.y * KICK_SHIFT * half;
    this.camera.position.set(sx, sy, this.distance);
    this.camera.lookAt(sx, sy, 0);

    this.material.userData.uniforms.uTime.value = t;

    // polvo de lo que se desprendió en este cuadro
    const now = t * 1000;
    if (this.field.dustFrame.pts.length) {
      const { hue, sat } = this.field.look;
      this._dustColor.setHSL((((hue % 360) + 360) % 360) / 360, sat, 0.92 - 0.3 * sat);
      this.pivot.updateMatrixWorld(true);
      const halfView = this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      this.dust.emit(this.field, this.mesh.matrixWorld, { now, dist: halfView * 2.3, color: this._dustColor });
    }
    this.dust.update(now, this.distance, this.field.death);
  }

  render() {
    this.rig.prepare();
    this.renderer.render(this.scene, this.camera);
  }
}
