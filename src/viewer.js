import './style.css';
import * as THREE from 'three';
import { FormField } from './form.js';
import { FormView } from './formView.js';
import { Pyramid } from './pyramid.js';
import { createSync } from './sync.js';

// Form window: it receives the splats from the main window and builds its own copy of the
// form, growing at the same pace. It also receives which chunks break off (the main window
// decides) and emits their dust. Meant for a second screen.
// The rotation is shared: it follows the pyramid's orientation. If the main window stops
// sending (e.g. it gets covered and the browser throttles it), the form keeps rotating at
// the last speeds received.

const field = new FormField({ resolution: 64, extent: 0.85 });

// A copy of the face canvases: it repeats the main window's strokes (for the strokes
// layer). This pyramid is not rendered as it is: the view uses its canvases.
const ink = new Pyramid();
let inkStroke = null; // { face, stroke } of the stroke in progress

function applyInk(e, now) {
  switch (e.ink) {
    case 'begin': {
      const face = ink.faces[e.face];
      inkStroke = face ? { face, stroke: ink.beginStroke(face, e.gesture) } : null;
      break;
    }
    case 'pt':
      if (inkStroke) ink.addPoint(inkStroke.face, inkStroke.stroke, e.x, e.y, e.w).sp = e.sp;
      break;
    case 'own': // the stroke's first points get their splat
      if (inkStroke) for (const p of inkStroke.stroke.pts) if (p.sp == null) p.sp = e.sp;
      break;
    case 'end':
      if (inkStroke) ink.endStroke(inkStroke.face, inkStroke.stroke);
      inkStroke = null;
      break;
    case 'fade':
      ink.fadeInk(e.ids, e.faces, now, e.dur);
      break;
  }
}
const container = document.getElementById('form-view');

// ── shared rotation
const rot = { angles: [0.32, 0.55, 0.06], speeds: [0, 0, 0], user: [0, 0, 0, 1], t: null };
const euler = new THREE.Euler();
const userQ = new THREE.Quaternion();
const orientation = new THREE.Quaternion();
const sharedNow = () => performance.timeOrigin + performance.now();
function currentOrientation() {
  const dt = rot.t === null ? 0 : Math.max(0, (sharedNow() - rot.t) / 1000);
  euler.set(
    rot.angles[0] + rot.speeds[0] * dt,
    rot.angles[1] + rot.speeds[1] * dt,
    rot.angles[2] + rot.speeds[2] * dt,
    'XYZ'
  );
  userQ.fromArray(rot.user);
  return orientation.setFromEuler(euler).premultiply(userQ);
}

const view = new FormView({
  container,
  canvas: document.getElementById('form-canvas'),
  field,
  getOrientation: currentOrientation,
  inkTextures: ink.faces.map((f) => f.texture),
  onDrag: {
    start: () => sync.post({ type: 'drag', phase: 'start' }),
    move: (dx, dy) => sync.post({ type: 'drag', phase: 'move', dx, dy }),
    end: () => sync.post({ type: 'drag', phase: 'end' }),
  },
});

function applyForm({ style, detail, look, lights, life, death }) {
  if (life) field.lifetime = life;
  if (death) field.setDeath(death);
  if (style) field.setStyle(style);
  if (detail !== undefined) field.setDetail(detail);
  if (look) field.setLook(look);
  if (lights) view.setLights(lights);
}

const sync = createSync((msg) => {
  const now = performance.now();
  switch (msg?.type) {
    case 'state':
      applyForm(msg);
      field.load(msg.splats || [], now);
      ink.load(msg.ink, now);
      inkStroke = null;
      if (msg.level !== undefined) view.setLevel(msg.level);
      if (msg.zoom !== undefined) view.setZoom(msg.zoom);
      break;
    case 'level':
      view.setLevel(msg.level);
      break;
    case 'zoom':
      view.setZoom(msg.k);
      break;
    case 'kick':
      view.setKick(msg.x, msg.y);
      break;
    case 'form':
      applyForm(msg);
      break;
    case 'lights':
      view.setLights(msg.lights);
      break;
    case 'rot':
      rot.angles = msg.angles;
      rot.speeds = msg.speeds;
      rot.user = msg.user;
      rot.t = msg.t;
      // the breathing rides on the same message: both windows breathe together
      view.setBreath(msg.pulse ?? 0, msg.breath ?? 1);
      break;
    // new splats and chunks that break off, in the same order as in the main window
    case 'events':
      for (const e of msg.list) {
        if (e.add) field.add(e.add, now);
        else if (e.die) field.killIds(e.die, now);
        else if (e.ink) applyInk(e, now);
      }
      break;
    case 'undo':
      field.removeGesture(msg.gesture);
      ink.removeGesture(msg.gesture);
      break;
    case 'clear':
      field.clear(now);
      ink.clearAll();
      inkStroke = null;
      break;
  }
});
sync.post({ type: 'hello' });

// layers: S adds (pyramid and lights, then the strokes), W removes (and tells the main window)
window.addEventListener('keydown', (e) => {
  if ((e.code !== 'KeyS' && e.code !== 'KeyW') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const level = Math.max(0, Math.min(2, view.level + (e.code === 'KeyS' ? 1 : -1)));
  view.setLevel(level);
  sync.post({ type: 'level', level });
});

// double click: fullscreen (for projecting)
container.addEventListener('dblclick', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
});
document.addEventListener('fullscreenchange', () => {
  document.body.classList.toggle('is-fullscreen', Boolean(document.fullscreenElement));
});

let last = performance.now();
let lastEmpty = null;
function frame(now) {
  // the first frame can arrive with an earlier timestamp
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  field.update(now);
  ink.updateInk(now);
  view.update(dt, now / 1000);
  view.render();
  const empty = field.bounds.empty && field.pending.length === 0;
  if (empty !== lastEmpty) {
    lastEmpty = empty;
    container.classList.toggle('is-empty', empty);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// console access, for experimenting
window.ra = { field, view, ink };
