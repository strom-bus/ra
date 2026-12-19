import * as THREE from 'three';

// Pirámide de base triangular (tetraedro regular): 3 lados + base, las 4 caras iguales.
// Al girar en varios ejes la base acaba haciendo de lado y viceversa.
// Cada cara tiene su propio lienzo (canvas) donde se dibuja.

export const FACE_NAMES = ['I', 'II', 'III', 'IV'];
export const TEX = 1024;

const MARGIN = 0.04;
const SIDE = 1 - 2 * MARGIN;
const TRI_H = (SIDE * Math.sqrt(3)) / 2;
const V0 = (1 - TRI_H) / 2;
const V1 = V0 + TRI_H;
// UV del triángulo inscrito en el lienzo: vértice superior, abajo-izquierda, abajo-derecha
const UV = [
  [0.5, V1],
  [MARGIN, V0],
  [1 - MARGIN, V0],
];
const TRI_PX = UV.map(([u, v]) => [u * TEX, (1 - v) * TEX]);
const TRI_AREA_PX = ((SIDE * TEX) ** 2 * Math.sqrt(3)) / 4;

const FILL_BASE = 0.022;

// vértices del tetraedro regular (circunradio 1): ápice arriba y los tres de la base
function tetraVertices() {
  const r = Math.sqrt(8) / 3;
  const apex = new THREE.Vector3(0, 1, 0);
  const base = [0, 1, 2].map((k) => {
    const a = (k * 2 * Math.PI) / 3;
    return new THREE.Vector3(r * Math.sin(a), -1 / 3, r * Math.cos(a));
  });
  return [apex, ...base];
}

// las cuatro caras (la última es la base), en el orden de FACE_NAMES
function faceTris([apex, b0, b1, b2]) {
  return [
    [apex, b0, b1],
    [apex, b1, b2],
    [apex, b2, b0],
    [b0, b2, b1],
  ];
}

// triángulo de una cara con sus UV (el lienzo de la cara) y su normal hacia fuera
function faceGeometry([a, b, c]) {
  const center = new THREE.Vector3().add(a).add(b).add(c).divideScalar(3);
  const normal = new THREE.Vector3()
    .subVectors(b, a)
    .cross(new THREE.Vector3().subVectors(c, a))
    .normalize();
  if (normal.dot(center) < 0) {
    [b, c] = [c, b];
    normal.negate();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray()], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(UV.flat(), 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([...normal.toArray(), ...normal.toArray(), ...normal.toArray()], 3));
  return { geometry, center, normal };
}

function edgeGeometry(v) {
  const pts = [];
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) pts.push(v[i], v[j]);
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

// La pirámide para las vistas de la forma: aristas, caras tenues y, si se le dan los
// lienzos de las caras (inkTextures), los trazos. setOpacity y setInkOpacity (0..1) los
// hacen aparecer y desaparecer por separado.
export function createPyramidFrame(inkTextures = null) {
  const v = tetraVertices();
  const group = new THREE.Group();
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const edges = new THREE.LineSegments(edgeGeometry(v), edgeMat);
  edges.renderOrder = 4;
  const fillMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const inkMats = [];
  const inkMeshes = [];
  faceTris(v).forEach((tri, i) => {
    const { geometry } = faceGeometry(tri);
    const fill = new THREE.Mesh(geometry, fillMat);
    fill.renderOrder = 1;
    group.add(fill);
    const tex = inkTextures?.[i];
    if (!tex) return;
    const back = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false });
    const front = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.FrontSide, depthWrite: false });
    const inkBack = new THREE.Mesh(geometry, back);
    const ink = new THREE.Mesh(geometry, front);
    inkBack.renderOrder = 2;
    ink.renderOrder = 3;
    group.add(inkBack, ink);
    inkMats.push({ front, back });
    inkMeshes.push(inkBack, ink);
  });
  group.add(edges);
  group.visible = false;
  let base = 0;
  let inkK = 0;
  const paintInk = () => {
    for (const m of inkMats) {
      m.front.opacity = base * inkK;
      m.back.opacity = 0.3 * base * inkK;
    }
    for (const m of inkMeshes) m.visible = base * inkK > 0.001;
  };
  paintInk();
  return {
    group,
    setOpacity(k) {
      base = k;
      edgeMat.opacity = 0.85 * k;
      fillMat.opacity = FILL_BASE * k;
      group.visible = k > 0.001;
      paintInk();
    },
    setInkOpacity(k) {
      inkK = k;
      paintInk();
    },
  };
}

export class Pyramid {
  constructor() {
    // Tiempo de vida de la tinta: cada punto del trazo pertenece a un grano (p.sp).
    // Cuando el grano se desprende, su tinta se desvanece y después desaparece.
    this.inkFade = new Map(); // id de grano → { start, dur }
    this.deadInk = new Set();
    this.root = new THREE.Group();  // flota
    this.group = new THREE.Group(); // gira
    this.root.add(this.group);

    this.vertices = tetraVertices();
    const [apex, ...base] = this.vertices;
    this.edgeLength = apex.distanceTo(base[0]);
    this.pxPerUnit = (SIDE * TEX) / this.edgeLength;

    this.clipPath = new Path2D();
    this.clipPath.moveTo(...TRI_PX[0]);
    this.clipPath.lineTo(...TRI_PX[1]);
    this.clipPath.lineTo(...TRI_PX[2]);
    this.clipPath.closePath();

    this.faces = faceTris(this.vertices).map((tri, i) => this._buildFace(i, tri));
    this.inkMeshes = this.faces.map((f) => f.ink);
    // vecinas: neighbors[k] es la cara que comparte la arista opuesta al vértice k
    // (en el orden de la geometría de la cara, el mismo de hit.barycoord)
    const corners = this.faces.map((f) => {
      const a = f.ink.geometry.attributes.position;
      return [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(a, k));
    });
    const has = (vs, p) => vs.some((q) => q.distanceToSquared(p) < 1e-8);
    this.faces.forEach((f, i) => {
      f.neighbors = [0, 1, 2].map((k) => {
        const e0 = corners[i][(k + 1) % 3];
        const e1 = corners[i][(k + 2) % 3];
        return corners.findIndex((vs, j) => j !== i && has(vs, e0) && has(vs, e1));
      });
    });

    this.edgeMaterial = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.edges = new THREE.LineSegments(edgeGeometry(this.vertices), this.edgeMaterial);
    this.edges.renderOrder = 4;
    this.group.add(this.edges);
  }

  _buildFace(index, tri) {
    const { geometry, center, normal } = faceGeometry(tri);

    const canvas = document.createElement('canvas');
    canvas.width = TEX;
    canvas.height = TEX;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: FILL_BASE,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const inkMat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    const inkBackMat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.3,
      side: THREE.BackSide,
      depthWrite: false,
    });

    const fill = new THREE.Mesh(geometry, fillMat);
    const inkBack = new THREE.Mesh(geometry, inkBackMat);
    const ink = new THREE.Mesh(geometry, inkMat);
    fill.renderOrder = 1;
    inkBack.renderOrder = 2;
    ink.renderOrder = 3;
    ink.userData.faceIndex = index;
    this.group.add(fill, inkBack, ink);

    const face = {
      index,
      name: FACE_NAMES[index],
      normal,          // local
      center,          // local
      canvas,
      ctx,
      texture,
      fill,
      ink,
      inkBack,
      fillMat,
      inkMat,
      inkBackMat,
      strokes: [],
      inkArea: 0,
      fadingUntil: 0,  // hay tinta desvaneciéndose hasta este momento
      lastRedraw: 0,
      highlight: 0,    // 0..1, animado desde fuera
    };
    this.redraw(face);
    return face;
  }

  setAnisotropy(n) {
    for (const f of this.faces) {
      f.texture.anisotropy = n;
      f.texture.needsUpdate = true;
    }
  }

  uvToCanvas(uv) {
    return { x: uv.x * TEX, y: (1 - uv.y) * TEX };
  }

  ink(face) {
    return Math.min(1, face.inkArea / TRI_AREA_PX);
  }

  beginStroke(face, gesture) {
    const stroke = { gesture, pts: [] };
    face.strokes.push(stroke);
    return stroke;
  }

  // Devuelve el punto (quien dibuja le asigna su grano en p.sp).
  addPoint(face, stroke, x, y, w) {
    const pts = stroke.pts;
    const prev = pts[pts.length - 1];
    const p = { x, y, w, sp: null };
    pts.push(p);
    if (prev) face.inkArea += Math.hypot(x - prev.x, y - prev.y) * w;
    else face.inkArea += Math.PI * (w / 2) ** 2;
    this._segment(face, pts, pts.length, false);
    face.texture.needsUpdate = true;
    return p;
  }

  // Los granos ids se desprendieron: su tinta se desvanece en dur ms.
  fadeInk(ids, faces, now, dur) {
    for (const id of ids) this.inkFade.set(id, { start: now, dur });
    for (const i of faces) {
      const f = this.faces[i];
      if (f) f.fadingUntil = Math.max(f.fadingUntil, now + dur);
    }
  }

  // Cada cuadro: repinta las caras con tinta desvaneciéndose (unas 30 veces por segundo).
  updateInk(now) {
    let finished = false;
    for (const [id, f] of this.inkFade) {
      if (now - f.start >= f.dur) {
        this.inkFade.delete(id);
        this.deadInk.add(id);
        finished = true;
      }
    }
    for (const face of this.faces) {
      if (!face.fadingUntil) continue;
      const done = now >= face.fadingUntil;
      if (done || now - face.lastRedraw >= 33) {
        this.redraw(face, now);
        if (done) face.fadingUntil = 0;
      }
    }
    return finished;
  }

  _inkAlpha(p, now) {
    if (p.sp == null) return 1;
    if (this.deadInk.has(p.sp)) return 0;
    const f = this.inkFade.get(p.sp);
    if (!f) return 1;
    const t = Math.min(1, (now - f.start) / f.dur);
    return 1 - t;
  }

  endStroke(face, stroke) {
    if (!stroke.pts.length) {
      face.strokes = face.strokes.filter((s) => s !== stroke);
      return;
    }
    this._segment(face, stroke.pts, stroke.pts.length, true);
    face.texture.needsUpdate = true;
  }

  // Devuelve los índices de las caras afectadas.
  removeGesture(gesture) {
    const touched = [];
    for (const face of this.faces) {
      const before = face.strokes.length;
      face.strokes = face.strokes.filter((s) => s.gesture !== gesture);
      if (face.strokes.length !== before) {
        this.redraw(face);
        touched.push(face.index);
      }
    }
    return touched;
  }

  // Los trazos para otra ventana: puntos (x, y, w, grano) y qué tinta se desvanece.
  snapshot(now) {
    return {
      faces: this.faces.map((f) => f.strokes.map((s) => ({ gesture: s.gesture, pts: s.pts.map((p) => [p.x, p.y, p.w, p.sp]) }))),
      fade: [...this.inkFade].map(([id, f]) => [id, now - f.start, f.dur]),
      dead: [...this.deadInk],
    };
  }

  load(snap, now) {
    this.clearAll();
    if (!snap) return;
    snap.faces.forEach((strokes, i) => {
      const face = this.faces[i];
      if (!face) return;
      face.strokes = strokes.map((s) => ({ gesture: s.gesture, pts: s.pts.map(([x, y, w, sp]) => ({ x, y, w, sp })) }));
    });
    for (const [id, elapsed, dur] of snap.fade) this.inkFade.set(id, { start: now - elapsed, dur });
    for (const id of snap.dead) this.deadInk.add(id);
    for (const face of this.faces) {
      face.fadingUntil = this.inkFade.size ? now + Math.max(0, ...snap.fade.map(([, e, d]) => d - e)) : 0;
      this.redraw(face, now);
    }
  }

  clearAll() {
    this.inkFade.clear();
    this.deadInk.clear();
    for (const face of this.faces) {
      face.strokes = [];
      face.fadingUntil = 0;
      this.redraw(face);
    }
  }

  redraw(face, now = performance.now()) {
    const { ctx } = face;
    face.lastRedraw = now;
    ctx.clearRect(0, 0, TEX, TEX);

    // número de la cara, discreto, junto al borde inferior
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.font = '500 26px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(face.name, TEX / 2, (1 - (V0 + 0.05)) * TEX);
    ctx.restore();

    // los trazos cuya tinta ya se fue del todo desaparecen
    face.strokes = face.strokes.filter((stroke) => {
      const gone = stroke.pts.length > 0 && stroke.pts.every((p) => p.sp != null && this.deadInk.has(p.sp));
      if (gone) for (const p of stroke.pts) this.deadInk.delete(p.sp);
      return !gone;
    });

    face.inkArea = 0;
    ctx.save();
    ctx.clip(this.clipPath);
    this._ink(ctx);
    for (const stroke of face.strokes) {
      const pts = stroke.pts;
      for (let n = 1; n <= pts.length; n++) {
        const a = n > 1 ? Math.min(this._inkAlpha(pts[n - 1], now), this._inkAlpha(pts[n - 2], now)) : this._inkAlpha(pts[0], now);
        if (a <= 0) continue;
        if (n > 1) face.inkArea += Math.hypot(pts[n - 1].x - pts[n - 2].x, pts[n - 1].y - pts[n - 2].y) * pts[n - 1].w * a;
        else face.inkArea += Math.PI * (pts[0].w / 2) ** 2 * a;
        ctx.globalAlpha = a;
        this._path(ctx, pts, n, false);
      }
      if (pts.length > 1) {
        const a = this._inkAlpha(pts[pts.length - 1], now);
        if (a > 0) {
          ctx.globalAlpha = a;
          this._path(ctx, pts, pts.length, true);
        }
      }
    }
    ctx.restore();
    face.texture.needsUpdate = true;
  }

  _ink(ctx) {
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  // Dibuja el tramo que añade el punto n (1-indexado) mientras se dibuja.
  _segment(face, pts, n, final) {
    const ctx = face.ctx;
    ctx.save();
    ctx.clip(this.clipPath);
    this._ink(ctx);
    this._path(ctx, pts, n, final);
    ctx.restore();
  }

  // El tramo del punto n, suavizado con cuadráticas por puntos medios.
  _path(ctx, pts, n, final) {
    ctx.beginPath();
    if (final) {
      if (n === 1) return; // el punto ya se dibujó
      const a = pts[n - 2];
      const b = pts[n - 1];
      ctx.lineWidth = b.w;
      ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (n === 1) {
      const p = pts[0];
      ctx.arc(p.x, p.y, p.w / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (n === 2) {
      const a = pts[0];
      const b = pts[1];
      ctx.lineWidth = (a.w + b.w) / 2;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.stroke();
    } else {
      const a = pts[n - 3];
      const b = pts[n - 2];
      const c = pts[n - 1];
      ctx.lineWidth = (a.w + b.w + c.w) / 3;
      ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
      ctx.stroke();
    }
  }

  // Opacidad del relleno según hover/dibujo, y la entrada inicial.
  applyVisibility(intro) {
    for (const f of this.faces) {
      f.fillMat.opacity = (FILL_BASE + f.highlight * 0.05) * intro;
      f.inkMat.opacity = intro;
      f.inkBackMat.opacity = 0.3 * intro;
    }
    this.edgeMaterial.opacity = 0.9 * intro;
  }
}
