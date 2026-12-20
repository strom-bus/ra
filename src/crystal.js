// Crystal style: the same drawn mass, but built like a bismuth crystal.
//
// 1. The field is discretized into axis-aligned voxels (a grid of R cells per side).
// 2. The exposed faces are merged into large rectangles (greedy meshing):
//    this produces the staircase terraces typical of bismuth.
// 3. Each rectangle is hollowed out with concentric steps (a hopper crystal),
//    with more steps the larger the face.
//
// Everything is written in local pyramid coordinates.

const MAX_STEPS = 4;
const MAX_DEPTH = 0.42; // total depth of the hollow, in cells (< 0.5: it never goes through)

export class CrystalBuilder {
  constructor() {
    this.cap = 0;          // capacity in vertices
    this.positions = null;
    this.normals = null;
    this.count = 0;        // vertices written
    this.arraysChanged = false;
    this._grow(150000);

    this.R = 0;
    this.occ = null;
    this.mask = null;
    this.bounds = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0, empty: true };
    this._p = [new Float32Array(3), new Float32Array(3), new Float32Array(3), new Float32Array(3)];
  }

  _grow(minVerts) {
    const cap = Math.max(minVerts, this.cap * 2);
    const pos = new Float32Array(cap * 3);
    const nor = new Float32Array(cap * 3);
    if (this.positions) {
      pos.set(this.positions.subarray(0, this.count * 3));
      nor.set(this.normals.subarray(0, this.count * 3));
    }
    this.positions = pos;
    this.normals = nor;
    this.cap = cap;
    this.arraysChanged = true;
  }

  // source: fine field (S³), extent: half side in local units, R: crystal cells per side
  build(source, S, extent, R, iso) {
    if (R !== this.R) {
      this.R = R;
      this.occ = new Uint8Array(R * R * R);
      this.mask = new Uint8Array(R * R);
      this.lo = new Int32Array(R);
      this.hi = new Int32Array(R);
      this.mid = new Int32Array(R);
    }
    const { occ, lo, hi, mid } = this;
    // the field keeps a 2-cell border with no density (see _stamp in form.js)
    const span = (S - 5) / R;
    for (let i = 0; i < R; i++) {
      lo[i] = Math.max(0, Math.floor(2 + i * span));
      hi[i] = Math.min(S - 1, Math.ceil(2 + (i + 1) * span));
      mid[i] = Math.min(S - 1, Math.round(2 + (i + 0.5) * span));
    }
    const core = iso * 2.4; // a thin stroke only fills the cell if its core passes through it

    // cell c ↔ local coordinate A·c + B
    const sh = S / 2;
    this.A = (span * extent) / sh;
    this.B = ((2 - sh) / sh) * extent;

    // occupancy: a cell is full if its center exceeds the threshold,
    // or if the dense core of a stroke passes through it (so that thin lines are not lost)
    const S2 = S * S;
    const R2 = R * R;
    let minI = R, minJ = R, minK = R, maxI = -1, maxJ = -1, maxK = -1;
    for (let k = 0; k < R; k++) {
      for (let j = 0; j < R; j++) {
        for (let i = 0; i < R; i++) {
          let full = source[mid[k] * S2 + mid[j] * S + mid[i]] > iso ? 1 : 0;
          if (!full) search: for (let z = lo[k]; z <= hi[k]; z++) {
            for (let y = lo[j]; y <= hi[j]; y++) {
              const row = z * S2 + y * S;
              for (let x = lo[i]; x <= hi[i]; x++) {
                if (source[row + x] > core) {
                  full = 1;
                  break search;
                }
              }
            }
          }
          occ[k * R2 + j * R + i] = full;
          if (full) {
            if (i < minI) minI = i; if (i > maxI) maxI = i;
            if (j < minJ) minJ = j; if (j > maxJ) maxJ = j;
            if (k < minK) minK = k; if (k > maxK) maxK = k;
          }
        }
      }
    }

    this.count = 0;
    const b = this.bounds;
    if (maxI < 0) {
      b.empty = true;
      return;
    }
    b.empty = false;
    b.minX = this.A * minI + this.B; b.maxX = this.A * (maxI + 1) + this.B;
    b.minY = this.A * minJ + this.B; b.maxY = this.A * (maxJ + 1) + this.B;
    b.minZ = this.A * minK + this.B; b.maxZ = this.A * (maxK + 1) + this.B;

    this._greedy();
  }

  _greedy() {
    const { R, occ, mask } = this;
    const R2 = R * R;
    const stride = [1, R, R2];
    const pos = [0, 0, 0];
    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3;
      const v = (d + 2) % 3;
      for (let sign = 1; sign >= -1; sign -= 2) {
        for (let x = 0; x < R; x++) {
          // mask of the exposed faces in this layer
          const nx = x + sign;
          const neighborInside = nx >= 0 && nx < R;
          let n = 0;
          for (let jv = 0; jv < R; jv++) {
            for (let iu = 0; iu < R; iu++) {
              pos[d] = x; pos[u] = iu; pos[v] = jv;
              const idx = pos[0] + pos[1] * R + pos[2] * R2;
              const a = occ[idx];
              const bOcc = neighborInside ? occ[idx + sign * stride[d]] : 0;
              mask[n++] = a && !bOcc ? 1 : 0;
            }
          }
          // merge into maximal rectangles
          for (let jv = 0; jv < R; jv++) {
            for (let iu = 0; iu < R; ) {
              const n0 = jv * R + iu;
              if (!mask[n0]) {
                iu++;
                continue;
              }
              let w = 1;
              while (iu + w < R && mask[n0 + w]) w++;
              let h = 1;
              grow: while (jv + h < R) {
                for (let k = 0; k < w; k++) {
                  if (!mask[n0 + k + h * R]) break grow;
                }
                h++;
              }
              for (let l = 0; l < h; l++) {
                for (let k = 0; k < w; k++) mask[n0 + k + l * R] = 0;
              }
              this._rect(d, u, v, sign, x + (sign > 0 ? 1 : 0), iu, jv, w, h);
              iu += w;
            }
          }
        }
      }
    }
  }

  // A face rectangle with stepped hollows toward its center.
  _rect(d, u, v, sign, pd, u0, v0, w, h) {
    const m = Math.min(w, h);
    const steps = m >= 2 ? Math.min(MAX_STEPS, Math.floor(m * 0.75)) : 0;
    const n = [0, 0, 0];
    n[d] = sign;

    if (!steps) {
      this._quadUV(d, u, v, sign, pd, u0, v0, u0 + w, v0 + h, 0, n);
      return;
    }

    const ins = (m * 0.5) / (steps + 1);
    const dep = Math.min(MAX_DEPTH, 0.14 * steps) / steps;
    const wall = [0, 0, 0];

    for (let k = 0; k < steps; k++) {
      const a0 = u0 + k * ins, a1 = u0 + w - k * ins;
      const b0 = v0 + k * ins, b1 = v0 + h - k * ins;
      const c0 = a0 + ins, c1 = a1 - ins;
      const e0 = b0 + ins, e1 = b1 - ins;
      const z = k * dep;
      const z2 = z + dep;

      // flat ring (4 trapezoids) at depth z
      this._quad4(d, u, v, sign, pd, [a0, b0, z], [a1, b0, z], [c1, e0, z], [c0, e0, z], n);
      this._quad4(d, u, v, sign, pd, [c0, e1, z], [c1, e1, z], [a1, b1, z], [a0, b1, z], n);
      this._quad4(d, u, v, sign, pd, [a0, b0, z], [c0, e0, z], [c0, e1, z], [a0, b1, z], n);
      this._quad4(d, u, v, sign, pd, [c1, e0, z], [a1, b0, z], [a1, b1, z], [c1, e1, z], n);

      // walls of the step, facing the center of the hollow
      wall[0] = wall[1] = wall[2] = 0;
      wall[v] = 1;
      this._quad4(d, u, v, sign, pd, [c0, e0, z], [c1, e0, z], [c1, e0, z2], [c0, e0, z2], wall);
      wall[v] = -1;
      this._quad4(d, u, v, sign, pd, [c0, e1, z], [c1, e1, z], [c1, e1, z2], [c0, e1, z2], wall);
      wall[v] = 0;
      wall[u] = 1;
      this._quad4(d, u, v, sign, pd, [c0, e0, z], [c0, e1, z], [c0, e1, z2], [c0, e0, z2], wall);
      wall[u] = -1;
      this._quad4(d, u, v, sign, pd, [c1, e0, z], [c1, e1, z], [c1, e1, z2], [c1, e0, z2], wall);
    }

    const s = steps * ins;
    this._quadUV(d, u, v, sign, pd, u0 + s, v0 + s, u0 + w - s, v0 + h - s, steps * dep, n);
  }

  _quadUV(d, u, v, sign, pd, a0, b0, a1, b1, z, n) {
    this._quad4(d, u, v, sign, pd, [a0, b0, z], [a1, b0, z], [a1, b1, z], [a0, b1, z], n);
  }

  // Four corners (u, v, depth) → two triangles oriented to match the normal.
  _quad4(d, u, v, sign, pd, q0, q1, q2, q3, n) {
    if (this.count + 6 > this.cap) this._grow(this.count + 6);
    const P = this._p;
    const qs = [q0, q1, q2, q3];
    const A = this.A, B = this.B;
    for (let i = 0; i < 4; i++) {
      const q = qs[i];
      const p = P[i];
      p[d] = (pd - sign * q[2]) * A + B;
      p[u] = q[0] * A + B;
      p[v] = q[1] * A + B;
    }
    // orientation: if the triangle faces the wrong way, the order is reversed
    const e1x = P[1][0] - P[0][0], e1y = P[1][1] - P[0][1], e1z = P[1][2] - P[0][2];
    const e2x = P[2][0] - P[0][0], e2y = P[2][1] - P[0][1], e2z = P[2][2] - P[0][2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    const pos = this.positions;
    const nor = this.normals;
    let o = this.count * 3;
    for (let i = 0; i < 6; i++) {
      const p = P[order[i]];
      pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
      nor[o] = n[0]; nor[o + 1] = n[1]; nor[o + 2] = n[2];
      o += 3;
    }
    this.count += 6;
  }
}
