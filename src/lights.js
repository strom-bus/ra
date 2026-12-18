import * as THREE from 'three';
import { damp } from './motion.js';

// Dos reflectores que iluminan la forma 3D. Cada uno se mueve sobre su propio arco
// (un círculo que pasa por los polos, girado según su ángulo horizontal) y se
// desplaza por él con el ángulo vertical. Con los valores por defecto los dos arcos
// quedan a 90°: juntos dibujan una esfera mínima alrededor de la pirámide.

export const GUIDE_RADIUS = 1.06; // justo por fuera de los vértices (circunradio 1)
const MAX_INTENSITY = 3;

// orbit: velocidad alrededor de la pirámide · arc: velocidad a lo largo de su arco (-100..100)
export const LIGHT_DEFAULTS = [
  { hue: 40, sat: 0, intensity: 65, az: 35, el: 35, orbit: 20, arc: 0 },   // luz A: principal
  { hue: 210, sat: 0, intensity: 30, az: -55, el: 8, orbit: 20, arc: 25 }, // luz B: relleno
];
export const LIGHT_MAX_SPEED = 36; // grados por segundo a velocidad 100

// Avanza una luz en el tiempo. La órbita gira su arco alrededor del eje vertical; el
// arco la lleva por su propio círculo, pasando por encima de los polos: al cruzar uno
// sigue por el otro lado (el mismo arco, con el ángulo horizontal girado 180°) y su
// sentido vertical se invierte. vdir guarda ese sentido. Devuelve null si no se mueve.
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

// Dirección desde el centro hacia la luz. az: 0° = delante (hacia la cámara), + a la derecha.
export function lightDirection(az, el, target = new THREE.Vector3()) {
  const a = THREE.MathUtils.degToRad(az);
  const e = THREE.MathUtils.degToRad(el);
  return target.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
}

export function lightColor(state, target = new THREE.Color()) {
  return target.setHSL(state.hue / 360, state.sat, 1 - 0.5 * state.sat);
}

// Iluminación de una escena: solo los dos reflectores. No hay luz ambiente ni
// contraluz blanco: lo que no mira a ninguna luz queda en negro.
// Los reflejos (envMap) también salen de los reflectores: un entorno negro con dos
// focos del color de cada luz, regenerado cuando cambian. Así el metal y el coral
// reflejan esas luces y no una habitación blanca.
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

  // llamar justo antes de pintar: regenera los reflejos una vez por cuadro como mucho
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
    float core = smoothstep(0.935, 0.97, k);      // el foco: un disco de ~18°
    float halo = pow(max(k, 0.0), 6.0);           // su resplandor
    float wash = pow(max(k, 0.0), 1.5);           // el baño de luz de ese lado (el otro queda negro)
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
    this.texture = this.target.texture; // siempre el mismo: los materiales no cambian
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

  // Con las luces en movimiento no hace falta rehacer los reflejos en cada cuadro:
  // se rehacen enseguida si algo cambió mucho (más de 2°, o el color) y si no, como
  // mucho cada 120 ms. Al detenerse quedan exactos.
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

// Textura de un disco (o un anillo) con borde suavizado, para que los puntos sean redondos.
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

// Guías visibles en la pantalla de control: un arco por luz y un punto donde está.
// El punto se puede arrastrar (ver Stage): al pasar por encima aparece un anillo y
// el arco de esa luz se marca un poco más.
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

      // haz tenue hacia el centro: indica hacia dónde apunta el reflector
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
      // el arco es el círculo vertical que contiene la dirección horizontal de la luz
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

  // la luz bajo el cursor (-1: ninguna) y la que se está arrastrando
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

  // anima el estado "caliente" (hover o arrastre): rápido al entrar, más suave al salir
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
      const on = 0.35 + 0.65 * Math.min(1, (it.intensity ?? 1) * 1.6); // una luz apagada se ve más tenue
      const hot = it.hot;
      it.arcMat.opacity = (0.14 + 0.26 * hot) * this.visibility;
      it.dotMat.opacity = Math.max(0.95 * on, hot) * this.visibility;
      it.dotMat.size = DOT_SIZE + (DOT_SIZE_HOT - DOT_SIZE) * hot;
      // el anillo crece desde 0.8, nunca desde cero
      it.ringMat.size = RING_SIZE * (0.8 + 0.2 * hot);
      it.ringMat.opacity = 0.55 * hot * this.visibility;
      it.halo.visible = hot > 0.001;
      it.beamMat.opacity = (0.08 + 0.12 * hot) * on * this.visibility;
    }
  }
}
