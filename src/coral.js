// Estilo "coral": un coral ramificado que crece desde el centro de la pirámide
// hacia lo que se dibuja.
//
// - Crecimiento por colonización del espacio: cada grano siembra unos puntos de
//   atracción a su alrededor; cada punto tira de la rama más cercana, que avanza un
//   paso hacia él hasta alcanzarlo. Las ramas se dividen solas donde los puntos se
//   separan, y todo nace de un mismo tronco: nada queda suelto.
// - Grosor por "modelo de tuberías": cada rama es tan gruesa como la suma (en potencia
//   γ) de las que salen de ella. Lo nuevo nace fino y lo viejo engorda.
// - Determinista: el árbol depende solo de la lista ordenada de granos y sus semillas.
//   La otra ventana obtiene el mismo coral, y al deshacer se reconstruye igual.
// - Cada nodo tiene su momento de nacer: las ramas se estiran paso a paso.
// - La textura de coral (poros con borde, puntas más claras) va en el material.
// - Tiempo de vida: cuando un grano muere, las ramas que hizo crecer se secan y se
//   desprenden como polvo, empezando por las puntas. Una rama que todavía sostiene
//   ramas vivas se queda: nada queda flotando.
// - Se alimenta de una lista ordenada de eventos (grano nuevo / grano muerto). Las
//   dos ventanas reciben los mismos eventos en el mismo orden: el mismo coral.

// Caras del tetraedro (circunradio 1): la cara opuesta al vértice v tiene normal -v, a 1/3.
const PLANES = (() => {
  const r = Math.sqrt(8) / 3;
  const verts = [[0, 1, 0]];
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * Math.PI) / 3;
    verts.push([r * Math.sin(a), -1 / 3, r * Math.cos(a)]);
  }
  return verts.map((v) => [-v[0], -v[1], -v[2]]);
})();
const PLANE_D = (1 / 3) * 0.93;
const ROOM_D = (1 / 3) * 0.985; // límite para el grosor

// Niveles del deslizador "detalle": pocas ramas gruesas → muchas, finas e intrincadas.
//   step: largo de cada paso de crecimiento · tip: radio de las puntas · maxR: radio máximo
//   per: puntos de atracción por grano · spread: radio de siembra (× radio del grano)
//   pore: frecuencia de los poros (en el material)
export const CORAL_LEVELS = [
  { step: 0.05, tip: 0.036, maxR: 0.09, per: 2, spread: 1.2, pore: 26 },
  { step: 0.045, tip: 0.031, maxR: 0.082, per: 2, spread: 1.3, pore: 30 },
  { step: 0.04, tip: 0.027, maxR: 0.078, per: 3, spread: 1.4, pore: 34 },
  { step: 0.035, tip: 0.024, maxR: 0.074, per: 3, spread: 1.5, pore: 38 },
  { step: 0.031, tip: 0.021, maxR: 0.07, per: 4, spread: 1.6, pore: 42 },
  { step: 0.027, tip: 0.018, maxR: 0.066, per: 4, spread: 1.7, pore: 47 },
  { step: 0.024, tip: 0.016, maxR: 0.061, per: 5, spread: 1.8, pore: 52 },
  { step: 0.021, tip: 0.014, maxR: 0.057, per: 6, spread: 1.9, pore: 58 },
];

const MAX_NODES = 7000;
const KILL = 2.6;       // un punto se da por alcanzado a KILL pasos de una rama
const SMOOTH = 0.5;     // cuánto sigue cada paso la dirección que traía la rama
const OUTWARD = 0.9;    // tendencia a crecer hacia fuera desde el centro, como una colonia (sin lazos)
const JITTER = 0.12;    // desorden orgánico en cada paso
const MAX_ITER = 200;
const MAX_AGE = 60;     // un punto que no se alcanza en tantos pasos se abandona
const STEP_MS = 12;     // un paso nace tanto después que el anterior
const SEG_MS = 130;     // y tarda esto en estirarse
const GAMMA = 2.9;
const CAP_PHIS = [0, 0.7, 1.2];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeOut = (g) => 1 - (1 - g) * (1 - g);

// ondulación suave del grosor a lo largo de las ramas (no repite a la vista)
const lump = (x, y, z) => Math.sin(x * 31.7 + z * 13.1 + 1.3) * Math.sin(y * 27.3 - x * 11.9 + 0.7);

export class CoralBuilder {
  constructor() {
    const N = MAX_NODES;
    // árbol
    this.px = new Float32Array(N);
    this.py = new Float32Array(N);
    this.pz = new Float32Array(N);
    this.parent = new Int32Array(N);
    this.birth = new Float64Array(N);
    this.firstChild = new Int32Array(N);
    this.nextSib = new Int32Array(N);
    this.owner = new Int32Array(N);     // id del grano que hizo crecer cada nodo
    this.doomed = new Uint8Array(N);    // su grano murió
    this.isGone = new Uint8Array(N);    // ya se desprendió
    this.goneAt = new Float64Array(N);
    this.fade = new Float32Array(N);
    // por cuadro
    this.g = new Float32Array(N);
    this.dx = new Float32Array(N);
    this.dy = new Float32Array(N);
    this.dz = new Float32Array(N);
    this.acc = new Float32Array(N);
    this.sum = new Float32Array(N);
    this.R = new Float32Array(N);
    this.main = new Int32Array(N);
    this.best = new Float32Array(N);
    // crecimiento
    this._sx = new Float32Array(N);
    this._sy = new Float32Array(N);
    this._sz = new Float32Array(N);
    this._cnt = new Int32Array(N);
    this._touched = [];
    // una cadena (con un punto de más: el arranque dentro de la rama madre)
    this._ci = new Int32Array(N + 1);

    this.positions = new Float32Array(0);
    this.normals = new Float32Array(0);
    this.tips = new Float32Array(0);
    this.count = 0;
    this.arraysChanged = false;
    this.bounds = { empty: true, minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
    this.dust = []; // polvo de las ramas que se desprendieron (x, y, z, ...)
    this.dustGroups = []; // trozos de ese polvo: inicio, cantidad (en partículas), clave

    this.level = -1;
    this._reset(0);
  }

  get nodes() {
    return this.n;
  }

  // ¿hay algo que animar? (ramas estirándose o desprendiéndose)
  isGrowing(now, fadeMs) {
    return now < this.lastBirth + SEG_MS + 16 || now < this.lastGone + fadeMs + 16;
  }

  _reset(level) {
    this.level = level;
    this.L = CORAL_LEVELS[level];
    this.n = 0;
    this.living = 0;
    this.goneCount = 0;
    this.alive = [];
    this.lastBirth = -Infinity;
    this.lastGone = -Infinity;
  }

  // ───────────────────────────── crecimiento

  // Desde cero, con los granos vivos en orden (al cambiar el detalle, deshacer, etc.).
  rebuild(splats, level) {
    this._reset(level);
    for (const sp of splats) this._addSplat(sp);
  }

  // Eventos en orden: { add: grano } o { die: grano }.
  apply(events, now, fadeMs) {
    for (const e of events) {
      if (e.add) this._addSplat(e.add);
      else if (e.die) this._killSplat(e.die.id, now, e.die.chunkKey ?? Math.random());
    }
    if (this.n > MAX_NODES - 1200 || this.goneCount > 3000) this._compact(now, fadeMs);
  }

  _addNode(x, y, z, parent, birth) {
    const i = this.n++;
    this.owner[i] = this._own;
    this.doomed[i] = 0;
    this.isGone[i] = 0;
    this.living++;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.parent[i] = parent;
    this.birth[i] = birth;
    this.firstChild[i] = -1;
    this.nextSib[i] = -1;
    if (parent >= 0) {
      this.nextSib[i] = this.firstChild[parent];
      this.firstChild[parent] = i;
    }
    if (birth > this.lastBirth) this.lastBirth = birth;
    return i;
  }

  _addSplat(sp) {
    const L = this.L;
    const rng = mulberry32(Math.floor(sp.seed * 4294967296));
    this._own = sp.id ?? -1;
    if (this.living === 0) this._addNode(0, 0, 0, -1, sp.born); // la raíz, en el centro

    const dk = L.step * KILL;
    const spread = sp.r * L.spread;
    const margin = L.tip * 2.6;
    const { px, py, pz } = this;
    for (let a = 0; a < L.per; a++) {
      let x, y, z;
      do {
        x = rng() * 2 - 1;
        y = rng() * 2 - 1;
        z = rng() * 2 - 1;
      } while (x * x + y * y + z * z > 1);
      x = sp.x + x * spread;
      y = sp.y + y * spread;
      z = sp.z + z * spread;
      // dentro de la pirámide, con margen para el grosor
      for (let pass = 0; pass < 2; pass++) {
        for (const nrm of PLANES) {
          const over = x * nrm[0] + y * nrm[1] + z * nrm[2] - (PLANE_D - margin);
          if (over > 0) {
            x -= nrm[0] * over;
            y -= nrm[1] * over;
            z -= nrm[2] * over;
          }
        }
      }
      // la rama más cercana
      let ci = 0;
      let cd = Infinity;
      for (let k = 0; k < this.n; k++) {
        if (this.isGone[k]) continue;
        const ex = px[k] - x, ey = py[k] - y, ez = pz[k] - z;
        const d = ex * ex + ey * ey + ez * ez;
        if (d < cd) {
          cd = d;
          ci = k;
        }
      }
      cd = Math.sqrt(cd);
      if (cd < dk) continue; // ya hay coral ahí
      this.alive.push({ x, y, z, ci, cd, age: 0, owner: this._own });
    }
    this._grow(sp.born, rng);
  }

  _grow(t0, rng) {
    const L = this.L;
    const D = L.step;
    const dk = D * KILL;
    const dup2 = (D * 0.4) ** 2;
    const { px, py, pz, parent, birth, firstChild, nextSib, _sx: sx, _sy: sy, _sz: sz, _cnt: cnt } = this;
    const touched = this._touched;
    let alive = this.alive;

    for (let iter = 0; iter < MAX_ITER && alive.length && this.n < MAX_NODES; iter++) {
      // cada punto tira de su rama más cercana
      touched.length = 0;
      for (const a of alive) {
        const j = a.ci;
        if (cnt[j] === 0) {
          touched.push(j);
          sx[j] = sy[j] = sz[j] = 0;
        }
        cnt[j]++;
        const inv = 1 / a.cd;
        sx[j] += (a.x - px[j]) * inv;
        sy[j] += (a.y - py[j]) * inv;
        sz[j] += (a.z - pz[j]) * inv;
      }

      const start = this.n;
      for (const j of touched) {
        cnt[j] = 0;
        let dx = sx[j], dy = sy[j], dz = sz[j];
        let len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) continue; // tirones opuestos: no avanza
        dx /= len; dy /= len; dz /= len;
        const p = parent[j];
        if (p >= 0) {
          const qx = px[j] - px[p], qy = py[j] - py[p], qz = pz[j] - pz[p];
          const ql = Math.hypot(qx, qy, qz) || 1;
          dx += (qx / ql) * SMOOTH;
          dy += (qy / ql) * SMOOTH;
          dz += (qz / ql) * SMOOTH;
        }
        const rl = Math.hypot(px[j], py[j], pz[j]);
        if (rl > 1e-4) {
          dx += (px[j] / rl) * OUTWARD;
          dy += (py[j] / rl) * OUTWARD;
          dz += (pz[j] / rl) * OUTWARD;
        }
        dx += (rng() - 0.5) * JITTER;
        dy += (rng() - 0.5) * JITTER;
        dz += (rng() - 0.5) * JITTER;
        len = Math.hypot(dx, dy, dz) || 1;
        const nx = px[j] + (dx / len) * D;
        const ny = py[j] + (dy / len) * D;
        const nz = pz[j] + (dz / len) * D;
        // no crece donde ya no cabe su grosor antes de la cara
        let room = Infinity;
        for (const nrm of PLANES) {
          const d = ROOM_D - (nx * nrm[0] + ny * nrm[1] + nz * nrm[2]);
          if (d < room) room = d;
        }
        if (room < L.tip * 1.6) continue;
        // sin ramas duplicadas
        let dup = false;
        for (let c = firstChild[j]; c >= 0; c = nextSib[c]) {
          const ex = px[c] - nx, ey = py[c] - ny, ez = pz[c] - nz;
          if (ex * ex + ey * ey + ez * ez < dup2) {
            dup = true;
            break;
          }
        }
        if (dup) continue;
        this._addNode(nx, ny, nz, j, Math.max(birth[j], t0) + STEP_MS);
        if (this.n >= MAX_NODES) break;
      }
      const end = this.n;

      // los puntos miran las ramas nuevas; los alcanzados (o abandonados) se van
      let w = 0;
      for (const a of alive) {
        for (let k = start; k < end; k++) {
          const ex = px[k] - a.x, ey = py[k] - a.y, ez = pz[k] - a.z;
          const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (d < a.cd) {
            a.cd = d;
            a.ci = k;
          }
        }
        a.age++;
        if (a.cd >= dk && a.age < MAX_AGE) alive[w++] = a;
      }
      alive.length = w;
      if (start === end) break;
    }
    this.alive = alive;
  }

  // ───────────────────────────── muerte

  // Muere un grano: sus nodos quedan condenados y sus puntos de atracción se van.
  _killSplat(id, now, key) {
    const { owner, isGone, doomed } = this;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (owner[i] === id && !isGone[i]) {
        doomed[i] = 1;
        any = true;
      }
    }
    this.alive = this.alive.filter((a) => a.owner !== id);
    if (any) this._prune(now, key);
  }

  // Se desprende todo nodo condenado que ya no sostiene ramas vivas. De las puntas
  // hacia dentro (los hijos siempre tienen índice mayor que el padre).
  // key: el trozo que se desprende (su polvo vuela junto)
  _prune(now, key = 0) {
    const { isGone, doomed, firstChild, nextSib } = this;
    let changed = false;
    const dustStart = this.dust.length / 3;
    for (let i = this.n - 1; i >= 0; i--) {
      if (isGone[i] || !doomed[i]) continue;
      let holds = false;
      for (let c = firstChild[i]; c >= 0; c = nextSib[c]) {
        if (!isGone[c]) {
          holds = true;
          break;
        }
      }
      if (holds) continue;
      isGone[i] = 1;
      this.goneAt[i] = now;
      this.living--;
      this.goneCount++;
      this.lastGone = now;
      this._dustFrom(i);
      changed = true;
    }
    if (!changed) return;
    const dustCount = this.dust.length / 3 - dustStart;
    if (dustCount > 0) this.dustGroups.push(dustStart, dustCount, key);
    // los puntos que tiraban de una rama que se fue buscan otra
    const { px, py, pz } = this;
    for (const a of this.alive) {
      if (!isGone[a.ci]) continue;
      let cd = Infinity;
      for (let k = 0; k < this.n; k++) {
        if (isGone[k]) continue;
        const ex = px[k] - a.x, ey = py[k] - a.y, ez = pz[k] - a.z;
        const d = ex * ex + ey * ey + ez * ez;
        if (d < cd) {
          cd = d;
          a.ci = k;
        }
      }
      a.cd = Math.sqrt(cd);
    }
    if (this.living === 0) this.alive = [];
  }

  // polvo a lo largo del tramo que se desprende, sobre su superficie
  _dustFrom(i) {
    const { px, py, pz, parent } = this;
    const p = parent[i] >= 0 ? parent[i] : i;
    const r = Math.max(this.R[i] || this.L.tip, this.L.tip * 0.6);
    const n = 2 + Math.round(r * 240);
    for (let k = 0; k < n; k++) {
      const u = Math.random();
      let ox = Math.random() - 0.5, oy = Math.random() - 0.5, oz = Math.random() - 0.5;
      const ol = Math.hypot(ox, oy, oz) || 1;
      const rr = (r * 0.9) / ol;
      this.dust.push(
        px[p] + (px[i] - px[p]) * u + ox * rr,
        py[p] + (py[i] - py[p]) * u + oy * rr,
        pz[p] + (pz[i] - pz[p]) * u + oz * rr
      );
    }
  }

  // Quita los nodos que ya terminaron de desprenderse, para no llenar la memoria.
  // Conserva el orden (padres antes que hijos); no cambia nada visible.
  _compact(now, fadeMs) {
    const n = this.n;
    const map = new Int32Array(n).fill(-1);
    let w = 0;
    for (let i = 0; i < n; i++) {
      if (this.isGone[i] && now - this.goneAt[i] >= fadeMs) continue;
      map[i] = w++;
    }
    if (w === n) return;
    const move = (arr) => {
      for (let i = 0; i < n; i++) if (map[i] >= 0) arr[map[i]] = arr[i];
    };
    for (const arr of [this.px, this.py, this.pz, this.birth, this.owner, this.doomed, this.isGone, this.goneAt, this.R]) move(arr);
    for (let i = 0; i < n; i++) {
      if (map[i] < 0) continue;
      const p = this.parent[i];
      this.parent[map[i]] = p >= 0 ? map[p] : -1;
    }
    this.n = w;
    this.firstChild.fill(-1, 0, w);
    this.nextSib.fill(-1, 0, w);
    for (let i = w - 1; i >= 0; i--) {
      const p = this.parent[i];
      if (p < 0) continue;
      this.nextSib[i] = this.firstChild[p];
      this.firstChild[p] = i;
    }
    let gone = 0;
    for (let i = 0; i < w; i++) gone += this.isGone[i];
    this.goneCount = gone;
    for (const a of this.alive) a.ci = map[a.ci];
  }

  // ───────────────────────────── malla

  // now: reloj · fadeMs: lo que tarda en irse una rama que se desprende · shrink: → 0 al borrar todo
  build({ now, fadeMs = 400, shrink = 1 }) {
    const n = this.n;
    const L = this.L;
    const { px, py, pz, parent, birth, g, dx, dy, dz, acc, sum, R, main, best, isGone, goneAt, fade } = this;

    // estiramiento de cada tramo (los padres siempre van antes que los hijos)
    for (let i = 0; i < n; i++) {
      const t = (now - birth[i]) / SEG_MS;
      g[i] = t <= 0 ? 0 : t >= 1 ? 1 : easeOut(t);
      // lo que se desprende adelgaza hasta desaparecer (y ya no se dibuja)
      fade[i] = 1;
      if (isGone[i]) {
        const f = 1 - (now - goneAt[i]) / fadeMs;
        if (f <= 0) g[i] = 0;
        else fade[i] = f * f;
      }
      const p = parent[i];
      if (p < 0 || g[i] === 0) {
        dx[i] = px[i];
        dy[i] = py[i];
        dz[i] = pz[i];
      } else {
        dx[i] = dx[p] + (px[i] - px[p]) * g[i];
        dy[i] = dy[p] + (py[i] - py[p]) * g[i];
        dz[i] = dz[p] + (pz[i] - pz[p]) * g[i];
      }
      sum[i] = 0;
      best[i] = -1;
      main[i] = -1;
    }

    // grosor: de las puntas hacia la raíz
    const tipG = L.tip ** GAMMA;
    const invG = 1 / GAMMA;
    for (let i = n - 1; i >= 0; i--) {
      if (g[i] === 0) continue;
      acc[i] = Math.max(tipG, sum[i]);
      // nunca más grueso que el espacio hasta la cara más cercana
      let room = Infinity;
      for (const nrm of PLANES) {
        const d = ROOM_D - (dx[i] * nrm[0] + dy[i] * nrm[1] + dz[i] * nrm[2]);
        if (d < room) room = d;
      }
      R[i] = Math.max(0.002, Math.min(L.maxR, acc[i] ** invG, room * 0.8)) * shrink * fade[i];
      const p = parent[i];
      if (p >= 0) {
        const w = acc[i] * g[i] * fade[i] ** GAMMA;
        sum[p] += w;
        if (w > best[p]) {
          best[p] = w;
          main[p] = i;
        }
      }
    }

    // cadenas: cada una sigue al hijo principal hasta una punta
    const chainStart = (i) => g[i] > 0 && (parent[i] < 0 || main[parent[i]] !== i);
    const segsFor = (r) => (r > 0.05 ? 10 : r > 0.028 ? 8 : 6);
    let verts = 0;
    for (let i = 0; i < n; i++) {
      if (!chainStart(i)) continue;
      let len = parent[i] < 0 ? 1 : 2;
      for (let k = main[i]; k >= 0; k = main[k]) len++;
      const seg = segsFor(R[i]);
      verts += (len - 1) * seg * 6 + 15 * seg + (parent[i] < 0 ? 15 * seg : 0);
    }
    this._ensure(verts);

    this._w = 0;
    const b = this.bounds;
    b.minX = b.minY = b.minZ = Infinity;
    b.maxX = b.maxY = b.maxZ = -Infinity;
    const ci = this._ci;
    for (let i = 0; i < n; i++) {
      if (!chainStart(i)) continue;
      let len = 0;
      if (parent[i] >= 0) ci[len++] = parent[i];
      for (let k = i; k >= 0; k = main[k]) ci[len++] = k;
      this._chain(ci, len, parent[i] >= 0 ? i : -1, segsFor(R[i]));
    }
    this.count = this._w / 3;
    b.empty = this.count === 0;
  }

  _ensure(verts) {
    if (verts * 3 <= this.positions.length) return;
    const cap = Math.ceil(verts * 1.5);
    this.positions = new Float32Array(cap * 3);
    this.normals = new Float32Array(cap * 3);
    this.tips = new Float32Array(cap);
    this.arraysChanged = true;
  }

  // Un tubo por una cadena de nodos. Si la cadena nace de otra rama (child >= 0), su
  // primer punto es el nodo madre pero con el grosor del hijo: arranca por dentro.
  _chain(ci, len, child, seg) {
    const { px, py, pz, dx, dy, dz, R } = this;
    const tip = this.L.tip;
    const b = this.bounds;
    let Nx = 0, Ny = 0, Nz = 0;
    let prev = null;
    for (let k = 0; k < len; k++) {
      const i = ci[k];
      // tangente con las posiciones finales (estables aunque el tramo esté naciendo)
      const a = ci[Math.max(0, k - 1)];
      const c = ci[Math.min(len - 1, k + 1)];
      let Tx = px[c] - px[a], Ty = py[c] - py[a], Tz = pz[c] - pz[a];
      const tl = Math.hypot(Tx, Ty, Tz) || 1;
      Tx /= tl; Ty /= tl; Tz /= tl;
      if (k === 0) {
        // normal inicial: cualquier perpendicular
        const ax = Math.abs(Tx) < 0.9 ? 1 : 0;
        const ay = 1 - ax;
        const d = ax * Tx + ay * Ty;
        Nx = ax - Tx * d; Ny = ay - Ty * d; Nz = -Tz * d;
      } else {
        // transporte paralelo: la sección no se retuerce
        const d = Nx * Tx + Ny * Ty + Nz * Tz;
        Nx -= Tx * d; Ny -= Ty * d; Nz -= Tz * d;
      }
      const nl = Math.hypot(Nx, Ny, Nz) || 1;
      Nx /= nl; Ny /= nl; Nz /= nl;

      const x = dx[i], y = dy[i], z = dz[i];
      let r = k === 0 && child >= 0 ? R[child] : R[i];
      r *= 1 + 0.1 * lump(px[i], py[i], pz[i]);
      const tipness = Math.min(1, Math.max(0, 1 - (r - tip) / (tip * 2)));
      const ring = this._ring(x, y, z, Tx, Ty, Tz, Nx, Ny, Nz, r, seg, k & 1);
      if (prev) this._strip(prev, ring, seg, prev.tip, tipness);
      ring.tip = tipness;
      prev = ring;

      if (x - r < b.minX) b.minX = x - r;
      if (y - r < b.minY) b.minY = y - r;
      if (z - r < b.minZ) b.minZ = z - r;
      if (x + r > b.maxX) b.maxX = x + r;
      if (y + r > b.maxY) b.maxY = y + r;
      if (z + r > b.maxZ) b.maxZ = z + r;

      if (k === len - 1) this._cap(x, y, z, Tx, Ty, Tz, Nx, Ny, Nz, r, seg, 1);
      if (k === 0 && child < 0) this._cap(x, y, z, -Tx, -Ty, -Tz, Nx, Ny, Nz, r, seg, tipness);
    }
  }

  // anillo: posiciones y normales (dos anillos de trabajo que se alternan)
  _ring(x, y, z, Tx, Ty, Tz, Nx, Ny, Nz, r, seg, slot) {
    const key = slot ? '_ringB' : '_ringA';
    let ring = this[key];
    if (!ring || ring.p.length < seg * 3) {
      ring = this[key] = { p: new Float32Array(32 * 3), n: new Float32Array(32 * 3), tip: 0 };
    }
    // B = T × N
    const Bx = Ty * Nz - Tz * Ny, By = Tz * Nx - Tx * Nz, Bz = Tx * Ny - Ty * Nx;
    for (let j = 0; j < seg; j++) {
      const t = (j / seg) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      const ox = Nx * c + Bx * s, oy = Ny * c + By * s, oz = Nz * c + Bz * s;
      const o = j * 3;
      ring.n[o] = ox; ring.n[o + 1] = oy; ring.n[o + 2] = oz;
      ring.p[o] = x + ox * r; ring.p[o + 1] = y + oy * r; ring.p[o + 2] = z + oz * r;
    }
    return ring;
  }

  _strip(A, B, seg, tipA, tipB) {
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      this._v(A, j, tipA); this._v(A, j1, tipA); this._v(B, j1, tipB);
      this._v(A, j, tipA); this._v(B, j1, tipB); this._v(B, j, tipB);
    }
  }

  _v(ring, j, tip) {
    const w = this._w;
    const o = j * 3;
    this.positions[w] = ring.p[o]; this.positions[w + 1] = ring.p[o + 1]; this.positions[w + 2] = ring.p[o + 2];
    this.normals[w] = ring.n[o]; this.normals[w + 1] = ring.n[o + 1]; this.normals[w + 2] = ring.n[o + 2];
    this.tips[w / 3] = tip;
    this._w = w + 3;
  }

  // media esfera que cierra un extremo (algo alargada: las puntas del coral son romas)
  _cap(x, y, z, Tx, Ty, Tz, Nx, Ny, Nz, r, seg, tip) {
    const Bx = Ty * Nz - Tz * Ny, By = Tz * Nx - Tx * Nz, Bz = Tx * Ny - Ty * Nx;
    if (!this._capRings) {
      this._capRings = [0, 1, 2].map(() => ({ p: new Float32Array(32 * 3), n: new Float32Array(32 * 3) }));
      this._apex = { p: new Float32Array(3), n: new Float32Array(3) };
    }
    const rings = this._capRings;
    for (let q = 0; q < 3; q++) {
      const phi = CAP_PHIS[q];
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const cx = x + Tx * r * 1.15 * sp, cy = y + Ty * r * 1.15 * sp, cz = z + Tz * r * 1.15 * sp;
      const { p, n: nn } = rings[q];
      for (let j = 0; j < seg; j++) {
        const t = (j / seg) * Math.PI * 2;
        const c = Math.cos(t), s = Math.sin(t);
        const ox = Nx * c + Bx * s, oy = Ny * c + By * s, oz = Nz * c + Bz * s;
        const o = j * 3;
        p[o] = cx + ox * r * cp; p[o + 1] = cy + oy * r * cp; p[o + 2] = cz + oz * r * cp;
        nn[o] = ox * cp + Tx * sp; nn[o + 1] = oy * cp + Ty * sp; nn[o + 2] = oz * cp + Tz * sp;
      }
    }
    this._strip(rings[0], rings[1], seg, tip, tip);
    this._strip(rings[1], rings[2], seg, tip, tip);
    const apex = this._apex;
    apex.p[0] = x + Tx * r * 1.15; apex.p[1] = y + Ty * r * 1.15; apex.p[2] = z + Tz * r * 1.15;
    apex.n[0] = Tx; apex.n[1] = Ty; apex.n[2] = Tz;
    const last = rings[2];
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      this._v(last, j, tip); this._v(last, j1, tip); this._v(apex, 0, tip);
    }
  }
}
