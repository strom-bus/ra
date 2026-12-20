import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { CrystalBuilder } from './crystal.js';
import { CoralBuilder, CORAL_LEVELS } from './coral.js';
import { clamp, easeOut, lerp } from './motion.js';

const fract = (x) => x - Math.floor(x);

// A 3D scalar field that fills up with whatever is drawn on the faces.
// Each stroke point is projected toward the center of the pyramid and deposits
// a blob of density there (a splat). The field is always stored at fine resolution;
// the form is extracted from it in one of three styles:
//
//   organic — an isosurface built with marching cubes: balloon-like.
//             With less detail it is simplified by vertex clustering:
//             same silhouette, fewer triangles, flat faces (low poly).
//   crystal — axis-aligned voxels, with faces merged and hollowed out in steps, like
//             a bismuth crystal. The detail sets the size of the voxel cell (the grid
//             has 6 to 36 cells per side).
//   coral   — a branching coral that grows from the center toward what is drawn, with
//             a pore texture. The detail goes from a few thick branches to many thin ones.
//
// Color and transparency (hue, saturation, opacity) apply to all three styles.
//
// Lifetime: each stroke is split into chunks (a run of consecutive splats). Each chunk
// breaks off at some point between 30% of its lifetime and the end: its density
// dissolves and leaves dust (dustFrame), which each view releases outward. The main
// window decides this (age); the other window only applies the deaths it receives (killIds).

const ISO = 0.5;
const GROW_MS = 320;       // how long a splat takes to grow fully (most of it in the first 150 ms)
const CLEAR_MS = 420;      // dissolve when everything is cleared
const STYLE_IN_MS = 420;   // entrance when the style changes
const DEATH_MIN = 0.3;     // the first chunk breaks off at 30% of the lifetime
const CHUNK_MAX = 40;      // consecutive splats of a stroke that break off as one chunk (1..40)

// How the drawing dies (slider values, 0..100):
//   mode    'implosion' | 'drift' | 'explosion'
//   chunk   size of the chunks that break off
//   size    size of the dust particles
//   detach  how fast the chunks break off (slow … fast)
//   flight  how fast the dust travels (slow … fast)
//   swirl   swirl of the dust
export const DEATH_DEFAULTS = { mode: 'drift', chunk: 44, size: 50, detach: 50, flight: 50, swirl: 25 };

const chunkHash = (gesture, index) => fract(Math.sin(gesture * 12.9898 + index * 78.233) * 43758.5453);

export const STYLES = ['organic', 'crystal', 'coral'];
// Levels of the "detalle" slider (0 = coarsest, last = finest), per style.
//   organic: size of the clustering cell (in field units, -1..1); 0 = smooth
//   crystal: cells per side of the voxel grid
//   coral:   index into CORAL_LEVELS
export const DETAIL = {
  organic: [0.36, 0.27, 0.2, 0.15, 0.11, 0.08, 0.055, 0],
  crystal: [6, 8, 10, 13, 16, 21, 28, 36],
  coral: [0, 1, 2, 3, 4, 5, 6, 7],
};
export const DETAIL_MAX = DETAIL.organic.length - 1;

export class FormField {
  constructor({ resolution = 64, extent = 0.85, maxPolyCount = 120000 } = {}) {
    this.extent = extent; // half the side of the field's cube, in pyramid units

    // source field, always fine
    this.srcRes = resolution;
    this.srcHalf = resolution / 2;
    this.source = new Float32Array(resolution ** 3);
    this.iso = ISO;

    // extractor for the organic style (never drawn directly: each view has its own mesh)
    this.mc = new MarchingCubes(resolution, new THREE.MeshBasicMaterial(), false, false, maxPolyCount);
    this.mc.field = this.source; // marching cubes reads the source field directly

    // low-poly output (same capacity as the marching cubes)
    this.lp = {
      positions: new Float32Array(this.mc.positionArray.length),
      normals: new Float32Array(this.mc.normalArray.length),
      count: 0,
    };
    this._clusters = new Map();
    this._vCluster = new Int32Array(maxPolyCount * 3);
    this._cSum = new Float32Array(maxPolyCount * 3 * 3);
    this._cNor = new Float32Array(maxPolyCount * 3 * 3);
    this._cCnt = new Uint32Array(maxPolyCount * 3);
    this._tris = new Set();

    // extractors for the crystal and coral styles
    this.crystal = new CrystalBuilder();
    this.coral = new CoralBuilder();
    this._coralEvents = []; // new and dead splats, in order, for the coral
    this._coralReset = true;
    this._coralBase = [];   // splats alive when a coral rebuild was requested

    // lifetime
    this.lifetime = 30000;  // ms
    this.death = { ...DEATH_DEFAULTS };
    this._lifeNow = 0;
    this.dying = [];        // splats that are breaking off
    // dust accumulated since the last update: pts (x, y, z, ...) and groups (start, count,
    // chunk key, ...), counted in particles. A chunk flies together even if it is spread
    // over several frames.
    this.dust = { pts: [], groups: [] };
    this.dustFrame = this.dust; // this frame's dust, for the views
    this._nextId = 0;
    this._gestureSeq = new Map();

    // look: hue 0..360, saturation 0..1, opacity 0..1
    this.look = { hue: 200, sat: 0, opacity: 1 };

    this.style = 'organic';
    this.detail = DETAIL_MAX;
    this.styleChangedAt = -Infinity;

    this.splats = [];   // every live splat (for undo and sync)
    this.pending = [];  // splats that are still growing
    this.clearing = null;
    this.dirty = false;

    this.views = [];
    this.bounds = { center: new THREE.Vector3(), radius: 0, empty: true };
  }

  get lowPoly() {
    return this.style === 'organic' && DETAIL.organic[this.detail] > 0;
  }

  // value to display: level 1..8
  get detailValue() {
    return this.detail + 1;
  }

  // triangles in the visible form
  get triangles() {
    if (this.style === 'crystal') return this.crystal.count / 3;
    if (this.style === 'coral') return this.coral.count / 3;
    return (this.lowPoly ? this.lp.count : this.mc.count) / 3;
  }

  get count() {
    return this.splats.length;
  }

  // How much form there is: the live splats (by how much they have grown) plus what is left
  // of those breaking off. Nothing while everything is being cleared. The sound bed follows it.
  get mass() {
    if (this.clearing) return 0;
    let m = 0;
    for (const sp of this.splats) m += sp.s > 0 ? Math.min(1, sp.applied / sp.s) : 0;
    for (const sp of this.dying) m += sp.dyingFrom > 0 ? Math.max(0, sp.applied / sp.dyingFrom) : 0;
    return m;
  }

  // how long a chunk takes to dissolve and its dust to leave: the longer the lifetime, the
  // slower; "desprende" and "vuelo" multiply it from ×4 (slow) to ×¼ (fast)
  get detachMs() {
    return clamp(this.lifetime * 0.05, 160, 2400) * 2 ** ((50 - this.death.detach) / 25);
  }

  // coral and crystal: how long a loose branch takes to burst, or a chunk of crystal to
  // break (and its dust to come out), in time with its sound. Short: it is a burst;
  // "desprende" stretches or shortens it a little
  get breakMs() {
    return clamp(this.detachMs * 0.1, 70, 240);
  }

  get dustMs() {
    return clamp(this.lifetime * 0.12, 1100, 15000) * 2 ** ((50 - this.death.flight) / 25);
  }

  // splats per chunk
  get chunkSize() {
    return Math.max(1, Math.round(CHUNK_MAX ** (this.death.chunk / 100)));
  }

  setDeath(d) {
    const before = this.chunkSize;
    Object.assign(this.death, d);
    if (this.chunkSize !== before) this._rechunk();
  }

  // A different chunk size: the splats are regrouped. Every splat joins its new chunk, but
  // it takes that chunk's time of death only if it has not passed yet (moving the slider
  // never kills anything outright).
  _rechunk() {
    const N = this.chunkSize;
    const T = this.lifetime;
    for (const sp of this.splats) {
      const key = chunkHash(sp.gesture, Math.floor(sp.seq / N));
      const deathF = DEATH_MIN + (0.97 - DEATH_MIN) * key + 0.03 * sp.seed;
      const ageF = sp.lifeBorn === undefined ? 0 : (this._lifeNow - sp.lifeBorn) / T;
      sp.chunkKey = key;
      if (deathF > ageF + 0.005) sp.deathF = deathF;
    }
  }

  // ───────────────────────────── views

  // A group holding the form, to add to any scene (each renderer gets its own).
  // It shares the vertex arrays: the form is computed once and shows in every scene.
  createView({ blob: blobMaterial, crystal: crystalMaterial, coral: coralMaterial }) {
    const group = new THREE.Group();
    const blob = new THREE.Mesh(new THREE.BufferGeometry(), blobMaterial);
    const crystal = new THREE.Mesh(new THREE.BufferGeometry(), crystalMaterial);
    const coral = new THREE.Mesh(new THREE.BufferGeometry(), coralMaterial);
    for (const m of [blob, crystal, coral]) m.frustumCulled = false;
    group.add(blob, crystal, coral);
    const view = { group, blob, crystal, coral };
    this._attachBlob(blob.geometry);
    this._attachCrystal(crystal.geometry);
    this._attachCoral(coral.geometry);
    this.views.push(view);
    this._applyView(view);
    this._applyLook(view);
    return group;
  }

  _attach(g, positions, normals, count) {
    const pos = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    const nor = new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pos);
    g.setAttribute('normal', nor);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    g.setDrawRange(0, count);
  }

  _attachBlob(g) {
    if (this.lowPoly) this._attach(g, this.lp.positions, this.lp.normals, this.lp.count);
    else this._attach(g, this.mc.positionArray, this.mc.normalArray, this.mc.count);
    g.userData.lowPoly = this.lowPoly;
  }

  _attachCrystal(g) {
    this._attach(g, this.crystal.positions, this.crystal.normals, this.crystal.count);
  }

  _attachCoral(g) {
    this._attach(g, this.coral.positions, this.coral.normals, this.coral.count);
    g.setAttribute('aTip', new THREE.BufferAttribute(this.coral.tips, 1).setUsage(THREE.DynamicDrawUsage));
  }

  _applyView(view) {
    view.blob.visible = this.style === 'organic';
    view.crystal.visible = this.style === 'crystal';
    view.coral.visible = this.style === 'coral';
    const pore = view.coral.material.userData.uniforms?.uPoreScale;
    if (pore) pore.value = CORAL_LEVELS[DETAIL.coral[this.detail]].pore;
    view.blob.scale.setScalar(this.extent);
    if (view.blob.geometry.userData.lowPoly !== this.lowPoly) {
      view.blob.geometry.dispose(); // frees the old buffers on the GPU
      this._attachBlob(view.blob.geometry);
    }
    const flat = this.lowPoly;
    if (view.blob.material.flatShading !== flat) {
      view.blob.material.flatShading = flat;
      view.blob.material.needsUpdate = true;
    }
  }

  // ───────────────────────────── look

  // hue 0..360, sat 0..1, opacity 0..1 (any of them may be omitted)
  setLook(look) {
    Object.assign(this.look, look);
    for (const v of this.views) this._applyLook(v);
  }

  _applyLook(view) {
    const { hue, sat, opacity } = this.look;
    const h = (((hue % 360) + 360) % 360) / 360;
    // saturation 0 = white (or metallic gray for crystal): the default look
    view.blob.material.color.setHSL(h, sat, 1 - 0.5 * sat);
    view.crystal.material.color.setHSL(h, sat * 0.85, lerp(0.8, 0.5, sat));
    view.coral.material.color.setHSL(h, sat * 0.9, lerp(0.84, 0.56, sat));

    const transparent = opacity < 0.999;
    for (const m of [view.blob.material, view.crystal.material, view.coral.material]) {
      m.opacity = opacity;
      m.transparent = transparent;
      m.depthWrite = !transparent;
      // transparent and double-sided: three draws the back faces first, then the front
      const side = transparent ? THREE.DoubleSide : THREE.FrontSide;
      if (m.side !== side) {
        m.side = side;
        m.needsUpdate = true;
      }
    }
  }

  // ───────────────────────────── style and detail

  setStyle(style, now = performance.now()) {
    if (!STYLES.includes(style) || style === this.style) return;
    this.style = style;
    this.styleChangedAt = now;
    this._requestCoralReset();
    this._applyDetail();
  }

  setDetail(level) {
    level = Math.max(0, Math.min(DETAIL_MAX, Math.round(level)));
    if (level === this.detail) return;
    this.detail = level;
    this._requestCoralReset();
    this._applyDetail();
  }

  _applyDetail() {
    for (const v of this.views) this._applyView(v);
    this.dirty = true;
  }

  // ───────────────────────────── splats

  // splat: { x, y, z, r, s, gesture, delay, seed, face, id }  — local pyramid coordinates.
  // id is optional: it is already set when the splat comes from the other window.
  add(splat, now) {
    // id shared between windows (the main one sets it)
    if (splat.id == null) splat.id = ++this._nextId;
    else this._nextId = Math.max(this._nextId, splat.id);
    const seq = this._gestureSeq.get(splat.gesture) || 0;
    this._gestureSeq.set(splat.gesture, seq + 1);
    const seed = splat.seed ?? fract(Math.sin(splat.x * 91.7 + splat.y * 47.3 + splat.z * 13.1) * 9631.7);
    const chunk = chunkHash(splat.gesture, Math.floor(seq / this.chunkSize));
    const sp = {
      id: splat.id,
      x: splat.x, y: splat.y, z: splat.z,
      r: splat.r, s: splat.s,
      gesture: splat.gesture,
      face: splat.face,
      seed,
      seq,
      chunkKey: chunk,
      born: now + (splat.delay || 0),
      // the fraction of its lifetime at which it breaks off (the same for the whole chunk,
      // plus a hair)
      deathF: DEATH_MIN + (0.97 - DEATH_MIN) * chunk + 0.03 * seed,
      applied: 0,
    };
    this.splats.push(sp);
    this.pending.push(sp);
    this._coralEvent({ add: sp });
    return sp;
  }

  // The coral is fed events in order. A rebuild starts from the splats alive at that
  // moment and continues with the events that arrive afterward: that moment falls at the
  // same point of the sequence in both windows, so the coral is the same.
  _coralEvent(e) {
    if (this.style === 'coral') this._coralEvents.push(e);
  }

  _requestCoralReset() {
    this._coralReset = true;
    this._coralBase = this.splats.slice();
    this._coralEvents.length = 0;
  }

  // Ages the splats (main window only). lifeNow is a clock that stops while paused.
  // Returns the splats that break off in this call.
  age(now, lifeNow) {
    const T = this.lifetime;
    this._lifeNow = lifeNow;
    let killed = null;
    for (const sp of this.splats) {
      if (sp.lifeBorn === undefined) sp.lifeBorn = lifeNow + Math.max(0, sp.born - now);
      if (lifeNow - sp.lifeBorn >= T * sp.deathF) (killed ||= []).push(sp);
    }
    if (killed) this._kill(killed, now);
    return killed || [];
  }

  // The other window: applies the deaths the main one decided.
  killIds(ids, now) {
    const set = new Set(ids);
    const list = this.splats.filter((sp) => set.has(sp.id));
    if (list.length) this._kill(list, now);
  }

  _kill(list, now) {
    const detach = this.detachMs;
    for (const sp of list) {
      sp.dyingStart = now;
      // each chunk dissolves at the rate in effect when it came loose; crystal breaks instead
      sp.detachMs = this.style === 'crystal' ? this.breakMs : detach;
      sp.dyingFrom = sp.applied;
      this.dying.push(sp);
      this._coralEvent({ die: sp });
      // coral releases its dust from the branches; the other styles, from the splat
      if (this.style !== 'coral') this._dustFrom(sp);
    }
    this.splats = this.splats.filter((sp) => sp.dyingStart === undefined);
    this.pending = this.pending.filter((sp) => sp.dyingStart === undefined);
    this.dirty = true;
  }

  _dustFrom(sp) {
    const n = Math.round(12 + sp.r * 240);
    const r = sp.r * 0.75;
    const { pts, groups } = this.dust;
    groups.push(pts.length / 3, n, sp.chunkKey);
    for (let k = 0; k < n; k++) {
      let x, y, z;
      do {
        x = Math.random() * 2 - 1;
        y = Math.random() * 2 - 1;
        z = Math.random() * 2 - 1;
      } while (x * x + y * y + z * z > 1);
      pts.push(sp.x + x * r, sp.y + y * r, sp.z + z * r);
    }
  }

  hasGesture(gesture) {
    return this.splats.some((sp) => sp.gesture === gesture);
  }

  removeGesture(gesture) {
    let changed = false;
    for (const sp of this.splats) {
      if (sp.gesture !== gesture) continue;
      if (sp.applied !== 0) {
        this._stamp(sp, -sp.applied);
        changed = true;
      }
      sp.dead = true;
    }
    for (const sp of this.dying) {
      if (sp.gesture !== gesture) continue;
      if (sp.applied !== 0) this._stamp(sp, -sp.applied);
      sp.applied = 0;
      sp.dead = true;
      changed = true;
    }
    this.splats = this.splats.filter((sp) => !sp.dead);
    this.pending = this.pending.filter((sp) => !sp.dead);
    this.dying = this.dying.filter((sp) => !sp.dead);
    this._requestCoralReset();
    if (changed) this.dirty = true;
  }

  clear(now, animate = true) {
    this.splats = [];
    this.pending = [];
    this.dying = [];
    this._requestCoralReset();
    if (animate && !this.bounds.empty) {
      this.clearing = { start: now };
    } else {
      this._wipe();
    }
  }

  // Full state for a window that connects late.
  snapshot(now) {
    return this.splats.map((sp) => ({
      id: sp.id,
      x: sp.x, y: sp.y, z: sp.z, r: sp.r, s: sp.s,
      gesture: sp.gesture,
      face: sp.face,
      seed: sp.seed,
      delay: Math.max(0, sp.born - now),
      grown: sp.applied >= sp.s,
    }));
  }

  load(list, now) {
    this._wipe();
    this.clearing = null;
    this.splats = [];
    this.pending = [];
    this.dying = [];
    this._requestCoralReset();
    for (const item of list) {
      const sp = this.add(item, now);
      if (item.grown) {
        this._stamp(sp, sp.s);
        sp.applied = sp.s;
        this.pending.pop();
      }
    }
    this.dirty = true;
  }

  // ───────────────────────────── loop

  update(now) {
    // this frame's dust (the views read it after update)
    this.dustFrame = this.dust;
    this.dust = { pts: [], groups: [] };

    // chunks breaking off: their density dissolves (slowly at first)
    if (this.dying.length) {
      let w = 0;
      for (const sp of this.dying) {
        const t = Math.min(1, (now - sp.dyingStart) / sp.detachMs);
        const target = sp.dyingFrom * (1 - t * t);
        const delta = target - sp.applied;
        if (delta !== 0) {
          this._stamp(sp, delta);
          sp.applied = target;
          this.dirty = true;
        }
        if (t < 1) this.dying[w++] = sp;
      }
      this.dying.length = w;
    }

    if (this.clearing) {
      const t = Math.min(1, (now - this.clearing.start) / CLEAR_MS);
      // Raising the threshold shrinks the form until it disappears.
      this.iso = ISO * (1 + easeOut(t) * 7);
      this.dirty = true;
      if (t >= 1) {
        this._wipe();
        this.clearing = null;
      }
    } else if (this.pending.length) {
      let done = 0;
      for (let i = 0; i < this.pending.length; i++) {
        const sp = this.pending[i];
        if (now < sp.born) continue;
        const t = Math.min(1, (now - sp.born) / GROW_MS);
        const target = sp.s * easeOut(t);
        const delta = target - sp.applied;
        if (delta !== 0) {
          this._stamp(sp, delta);
          sp.applied = target;
          this.dirty = true;
        }
        if (t >= 1) {
          sp.applied = sp.s;
          sp.grown = true;
          done++;
        }
      }
      if (done) this.pending = this.pending.filter((sp) => !sp.grown);
    }

    // the coral keeps stretching even when the field does not change
    if (this.style === 'coral' && this.coral.isGrowing(now, this.breakMs)) this.dirty = true;

    // brief entrance when the style changes: from 0.94 to 1, never from 0
    const st = Math.min(1, (now - this.styleChangedAt) / STYLE_IN_MS);
    const scale = lerp(0.94, 1, easeOut(st));
    for (const v of this.views) v.group.scale.setScalar(scale);

    if (!this.dirty) return false;
    this.dirty = false;
    if (this.style === 'crystal') this._buildCrystal();
    else if (this.style === 'coral') this._buildCoral(now);
    else this._polygonize();
    return true;
  }

  _wipe() {
    this.source.fill(0);
    this.iso = ISO;
    this.dirty = true;
  }

  // Deposits density into the source field with a smooth, compactly supported kernel:
  // (1 - d²/R²)²
  _stamp(sp, amount) {
    const size = this.srcRes;
    const half = this.srcHalf;
    const { extent } = this;
    const field = this.source;
    const ci = (sp.x / extent) * half + half;
    const cj = (sp.y / extent) * half + half;
    const ck = (sp.z / extent) * half + half;
    const rc = (sp.r / extent) * half;
    const inv = 1 / (rc * rc);
    const lo = 2;
    const hi = size - 3;
    const i0 = Math.max(lo, Math.ceil(ci - rc));
    const i1 = Math.min(hi, Math.floor(ci + rc));
    const j0 = Math.max(lo, Math.ceil(cj - rc));
    const j1 = Math.min(hi, Math.floor(cj + rc));
    const k0 = Math.max(lo, Math.ceil(ck - rc));
    const k1 = Math.min(hi, Math.floor(ck + rc));
    const size2 = size * size;
    for (let k = k0; k <= k1; k++) {
      const dz = k - ck;
      const dz2 = dz * dz;
      for (let j = j0; j <= j1; j++) {
        const dy = j - cj;
        const dyz = dy * dy + dz2;
        const row = k * size2 + j * size;
        for (let i = i0; i <= i1; i++) {
          const dx = i - ci;
          const d = (dx * dx + dyz) * inv;
          if (d >= 1) continue;
          const w = 1 - d;
          field[row + i] += amount * w * w;
        }
      }
    }
  }

  // ───────────────────────────── organic

  _polygonize() {
    const mc = this.mc;
    mc.isolation = this.iso;
    mc.normal_cache.fill(0); // the whole field changes: the normals must be invalidated by hand
    mc.update();

    const n = mc.count;
    if (this.lowPoly) {
      this._simplify(DETAIL.organic[this.detail]);
      for (const v of this.views) this._markDirty(v.blob.geometry, this.lp.count);
    } else {
      for (const v of this.views) this._markDirty(v.blob.geometry, n);
    }

    this._boundsFrom(mc.positionArray, n, this.extent);
  }

  // Low poly by vertex clustering: the vertices that fall in the same cell are
  // merged into one (their average). The triangles left with three distinct
  // vertices make up the simplified mesh; the silhouette is preserved.
  _simplify(cell) {
    const n = this.mc.count;
    const P = this.mc.positionArray;
    const N = this.mc.normalArray;
    const map = this._clusters;
    const vc = this._vCluster;
    const sum = this._cSum;
    const nor = this._cNor;
    const cnt = this._cCnt;
    map.clear();
    const inv = 1 / cell;
    let clusters = 0;

    for (let v = 0; v < n; v++) {
      const o = v * 3;
      const qx = Math.floor(P[o] * inv + 0.37) + 512;
      const qy = Math.floor(P[o + 1] * inv + 0.61) + 512;
      const qz = Math.floor(P[o + 2] * inv + 0.19) + 512;
      const key = (qx * 1024 + qy) * 1024 + qz;
      let id = map.get(key);
      if (id === undefined) {
        id = clusters++;
        map.set(key, id);
        const c = id * 3;
        sum[c] = sum[c + 1] = sum[c + 2] = 0;
        nor[c] = nor[c + 1] = nor[c + 2] = 0;
        cnt[id] = 0;
      }
      const c = id * 3;
      sum[c] += P[o]; sum[c + 1] += P[o + 1]; sum[c + 2] += P[o + 2];
      nor[c] += N[o]; nor[c + 1] += N[o + 1]; nor[c + 2] += N[o + 2];
      cnt[id]++;
      vc[v] = id;
    }
    for (let id = 0; id < clusters; id++) {
      const c = id * 3;
      const k = 1 / cnt[id];
      sum[c] *= k; sum[c + 1] *= k; sum[c + 2] *= k;
    }

    const tris = this._tris;
    tris.clear();
    const out = this.lp.positions;
    const outN = this.lp.normals;
    let w = 0;
    const K = clusters + 1;
    for (let t = 0; t < n; t += 3) {
      const a = vc[t];
      let b = vc[t + 1], c = vc[t + 2];
      if (a === b || b === c || a === c) continue;
      // no duplicates: key of the sorted triple
      let x = a, y = b, z = c, tmp;
      if (x > y) { tmp = x; x = y; y = tmp; }
      if (y > z) { tmp = y; y = z; z = tmp; }
      if (x > y) { tmp = x; x = y; y = tmp; }
      const key = (x * K + y) * K + z;
      if (tris.has(key)) continue;
      tris.add(key);

      const pa = a * 3, pb = b * 3, pc = c * 3;
      const e1x = sum[pb] - sum[pa], e1y = sum[pb + 1] - sum[pa + 1], e1z = sum[pb + 2] - sum[pa + 2];
      const e2x = sum[pc] - sum[pa], e2y = sum[pc + 1] - sum[pa + 1], e2z = sum[pc + 2] - sum[pa + 2];
      let fx = e1y * e2z - e1z * e2y;
      let fy = e1z * e2x - e1x * e2z;
      let fz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(fx, fy, fz);
      if (len < 1e-12) continue;
      // orientation: outward, following the cluster's original normals
      const sx = nor[pa] + nor[pb] + nor[pc];
      const sy = nor[pa + 1] + nor[pb + 1] + nor[pc + 1];
      const sz = nor[pa + 2] + nor[pb + 2] + nor[pc + 2];
      if (fx * sx + fy * sy + fz * sz < 0) {
        tmp = b; b = c; c = tmp;
        fx = -fx; fy = -fy; fz = -fz;
      }
      fx /= len; fy /= len; fz /= len;
      for (const id of [a, b, c]) {
        const s = id * 3;
        out[w] = sum[s]; out[w + 1] = sum[s + 1]; out[w + 2] = sum[s + 2];
        outN[w] = fx; outN[w + 1] = fy; outN[w + 2] = fz;
        w += 3;
      }
    }
    this.lp.count = w / 3;
  }

  // ───────────────────────────── crystal

  _buildCrystal() {
    const c = this.crystal;
    c.build(this.source, this.srcRes, this.extent, DETAIL.crystal[this.detail], this.iso);
    if (c.arraysChanged) {
      c.arraysChanged = false;
      for (const v of this.views) {
        v.crystal.geometry.dispose();
        this._attachCrystal(v.crystal.geometry);
      }
    }
    for (const v of this.views) this._markDirty(v.crystal.geometry, c.count);

    const cb = c.bounds;
    if (cb.empty || c.count === 0) {
      this.bounds.empty = true;
      this.bounds.radius = 0;
      return;
    }
    this._setBounds(cb.minX, cb.minY, cb.minZ, cb.maxX, cb.maxY, cb.maxZ);
  }

  // ───────────────────────────── coral

  _buildCoral(now) {
    // while clearing, the branches thin out until they disappear
    const shrink = this.clearing ? Math.max(0, (ISO / this.iso - 0.125) / 0.875) : 1;
    const c = this.coral;
    if (!this.clearing) {
      const level = DETAIL.coral[this.detail];
      if (this._coralReset || c.level !== level) {
        c.rebuild(this._coralReset ? this._coralBase : this.splats, level);
        this._coralReset = false;
        this._coralBase = [];
      }
      if (this._coralEvents.length) {
        c.apply(this._coralEvents, now, this.breakMs);
        this._coralEvents.length = 0;
      }
      if (c.dust.length) {
        const { pts, groups } = this.dustFrame;
        const offset = pts.length / 3;
        const dg = c.dustGroups;
        for (let k = 0; k < dg.length; k += 3) groups.push(dg[k] + offset, dg[k + 1], dg[k + 2]);
        for (const v of c.dust) pts.push(v);
        c.dust.length = 0;
        c.dustGroups.length = 0;
      }
    }
    c.build({ now, fadeMs: this.breakMs, shrink });
    if (c.arraysChanged) {
      c.arraysChanged = false;
      for (const v of this.views) {
        v.coral.geometry.dispose();
        this._attachCoral(v.coral.geometry);
      }
    }
    for (const v of this.views) {
      const g = v.coral.geometry;
      this._markDirty(g, c.count);
      const tip = g.getAttribute('aTip');
      tip.clearUpdateRanges();
      tip.addUpdateRange(0, c.count);
      tip.needsUpdate = true;
    }
    const cb = c.bounds;
    if (cb.empty) {
      this.bounds.empty = true;
      this.bounds.radius = 0;
      return;
    }
    this._setBounds(cb.minX, cb.minY, cb.minZ, cb.maxX, cb.maxY, cb.maxZ);
  }

  // ───────────────────────────── shared

  _boundsFrom(p, n, scale) {
    const b = this.bounds;
    if (n === 0) {
      b.empty = true;
      b.radius = 0;
      return;
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const step = n > 30000 ? 9 : 3; // sampling: enough for the framing
    for (let i = 0; i < n * 3; i += step) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    this._setBounds(minX * scale, minY * scale, minZ * scale, maxX * scale, maxY * scale, maxZ * scale);
  }

  _markDirty(g, count) {
    g.setDrawRange(0, count);
    for (const name of ['position', 'normal']) {
      const attr = g.getAttribute(name);
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * 3);
      attr.needsUpdate = true;
    }
  }

  _setBounds(minX, minY, minZ, maxX, maxY, maxZ) {
    const b = this.bounds;
    b.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
    b.radius = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2;
    b.empty = false;
  }
}

// ───────────────────────────── materials

// Organic: matte, with a very slight breathing.
// The deformation depends only on the position (not on the normal) so that flat
// low-poly faces do not come apart. uPulse widens the breathing with the sound level
// and uBreath scales all of it (0 = still surface); see FormView.setBreath.
export function createFormMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uBreath: { value: 1 },
  };
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPulse = uniforms.uPulse;
    shader.uniforms.uBreath = uniforms.uBreath;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nuniform float uPulse;\nuniform float uBreath;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 drift = vec3(
          sin(position.y * 6.0 + uTime * 1.3) * sin(position.z * 7.0 - uTime * 0.7),
          sin(position.z * 6.5 - uTime * 1.1) * sin(position.x * 7.5 + uTime * 0.8),
          sin(position.x * 7.0 + uTime * 0.9) * sin(position.y * 6.0 - uTime * 1.2)
        );
        transformed += drift * (0.01 + uPulse * 0.05) * uBreath;`
      );
  };
  material.userData.uniforms = uniforms;
  return material;
}

// The three materials of a view. envMap holds the reflections of the two spotlights
// (LightRig.envMap): each renderer has its own.
export function createViewMaterials(envMap) {
  const blob = createFormMaterial();
  blob.envMap = envMap;
  blob.envMapIntensity = 0.6;

  // crystal (bismuth): polished metal; it only shines where it reflects a spotlight
  const crystal = new THREE.MeshStandardMaterial({
    color: 0xc4c4c4,
    metalness: 0.85,
    roughness: 0.28,
    envMap,
    envMapIntensity: 1.2,
  });

  return { blob, crystal, coral: createCoralMaterial(envMap) };
}

// Coral: matte and porous. The texture is computed in the shader from the position in
// the pyramid (so it does not slide as the form turns): one Voronoi cell per corallite,
// with a pit in the center, a raised rim and walls between neighbors. The gradient of the
// relief is computed exactly, not from screen-space derivatives (which pixelate it). The
// pits are darkened and the tips (aTip) are lighter, like new growth.
// When the pores become smaller than a pixel they fade out (no flicker).
function createCoralMaterial(envMap) {
  const uniforms = {
    uPoreScale: { value: 40 },
    uPoreDepth: { value: 0.11 },
  };
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0,
    envMap,
    envMapIntensity: 0.9,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPoreScale = uniforms.uPoreScale;
    shader.uniforms.uPoreDepth = uniforms.uPoreDepth;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTip;\nvarying vec3 vCoralPos;\nvarying float vTip;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoralPos = position;\nvTip = aTip;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPoreScale;
uniform float uPoreDepth;
uniform mat3 normalMatrix;
varying vec3 vCoralPos;
varying float vTip;
vec3 coralHash(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}
// Voronoi: distance to the nearest center (f1) and to the second nearest (f2), with the
// vectors toward them, to compute the relief and its exact gradient (no screen-space derivatives)
void coralWorley(vec3 p, out float f1, out float f2, out vec3 r1, out vec3 r2) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f1 = 8.0; f2 = 8.0;
  r1 = vec3(1.0); r2 = vec3(1.0);
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + 0.1 + 0.8 * coralHash(i + g) - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; r2 = r1; f1 = d; r1 = r; } else if (d < f2) { f2 = d; r2 = r; }
  }
  f1 = sqrt(f1);
  f2 = sqrt(f2);
}
float coralDss(float e0, float e1, float x) {
  float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return 6.0 * t * (1.0 - t) / (e1 - e0);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 cp = vCoralPos * uPoreScale;
  float f1, f2;
  vec3 r1, r2;
  coralWorley(cp, f1, f2, r1, r2);
  vec3 g1 = -r1 / max(f1, 1e-4);       // gradient of f1
  vec3 g2 = -r2 / max(f2, 1e-4);
  // cup: a pit in the center, a raised rim around it, walls between corallites
  float pit = 1.0 - smoothstep(0.06, 0.3, f1);
  float rimIn = smoothstep(0.2, 0.33, f1);
  float rimOut = 1.0 - smoothstep(0.33, 0.5, f1);
  float dRim = coralDss(0.2, 0.33, f1) * rimOut - rimIn * coralDss(0.33, 0.5, f1);
  float dPit = -coralDss(0.06, 0.3, f1);
  float dWall = -coralDss(0.0, 0.14, f2 - f1);
  vec3 grad = (0.55 * dRim - dPit) * g1 + 0.3 * dWall * (g2 - g1);
  // if the pores become smaller than a pixel, they fade out
  float fade = 1.0 - smoothstep(0.3, 0.75, length(fwidth(cp)));
  vec3 gv = normalMatrix * (grad * uPoreDepth * fade);
  normal = normalize(normal - (gv - normal * dot(gv, normal)));
  diffuseColor.rgb *= 1.0 - pit * fade * 0.55;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vTip * 0.3);
}`);
  };
  material.userData.uniforms = uniforms;
  return material;
}
