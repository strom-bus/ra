import { FACE_NAMES } from './pyramid.js';
import { EASE_OUT_CSS, reducedMotion } from './motion.js';

// Panel lateral: el estado de cada cara, las pestañas de controles (forma, giro, luces,
// vida, sonido) y los botones, con "mantener para borrar".

const HOLD_MS = 1100; // la misma duración que la transición de .hold-fill en style.css

// el papel de una cara según hacia dónde mira, como se muestra en la lista
const ROLE_LABEL = { top: 'arriba', side: 'lado', bottom: 'abajo' };

// Tiempo de vida: deslizador logarítmico de 1 s a 5 min.
const LIFE_MIN = 1000;
const LIFE_MAX = 300000;
export const lifeFromSlider = (v) => LIFE_MIN * (LIFE_MAX / LIFE_MIN) ** (v / 1000);
export function formatLife(ms) {
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1)} s`;
  if (s < 60) return `${Math.round(s)} s`;
  const m = s / 60;
  return `${m < 10 ? Math.round(m * 10) / 10 : Math.round(m)} min`;
}

export function createUI({
  onStyle, onDetail, onLook, onAxes, onLights, onBrush, onLife, onDeath,
  onSound, onVolume, onFx, onPause, onUndo, onClear, onPopout,
}) {
  const $ = (id) => document.getElementById(id);

  // ── pestañas (forma / giro / luz a / luz b / vida / sonido)
  const tabs = $('tabs');
  const tabBtns = [...tabs.querySelectorAll('[role="tab"]')];
  const selectTab = (name, focus = false) => {
    tabs.dataset.value = name;
    tabBtns.forEach((b, i) => {
      const on = b.dataset.tab === name;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      $(b.getAttribute('aria-controls')).classList.toggle('is-active', on);
      if (on) {
        tabs.style.setProperty('--tab', String(i));
        if (focus) b.focus();
      }
    });
  };
  tabBtns.forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = tabBtns.findIndex((b) => b.dataset.tab === tabs.dataset.value);
    const next = tabBtns[(i + (e.key === 'ArrowLeft' ? -1 : 1) + tabBtns.length) % tabBtns.length];
    selectTab(next.dataset.tab, true);
  });

  // deslizador con su valor a la derecha
  const bindRange = (id, format, onInput) => {
    const input = $(id);
    const out = $(`${id}-out`);
    const paint = () => {
      if (out) out.textContent = format ? format(Number(input.value)) : input.value;
    };
    input.addEventListener('input', () => {
      paint();
      onInput(Number(input.value));
    });
    return { input, paint };
  };
  const hsl = (h, s) => `hsl(${h} ${Math.round(s * 100)}% ${Math.round((1 - 0.5 * s) * 100)}%)`;

  // ── filas de caras
  const list = $('faces');
  const rows = FACE_NAMES.map((name, i) => {
    const li = document.createElement('li');
    li.className = 'face';
    li.dataset.index = String(i);
    li.innerHTML = `
      <span class="face-name"><span>${name}</span></span>
      <span class="face-role">${ROLE_LABEL.side}</span>
      <span class="meter" aria-hidden="true">
        <span class="meter-act"></span><span class="meter-fill"></span>
      </span>
      <span class="face-ink">0%</span>
      <span class="face-sound" title="nota de la cara">—</span>`;
    list.appendChild(li);
    return {
      li,
      role: li.querySelector('.face-role'),
      fill: li.querySelector('.meter-fill'),
      act: li.querySelector('.meter-act'),
      ink: li.querySelector('.face-ink'),
      note: li.querySelector('.face-sound'),
      // lo último pintado en la fila, para no tocar el DOM si no cambió
      last: {
        role: 'side', ink: -1, inkText: '', act: -1, back: null, drawing: null, note: '', sounding: null,
      },
    };
  });

  // ── grupo de opciones con un indicador que se desliza (estilo, final, efecto, onda)
  // attr: el data-* de cada botón que lleva su valor
  const bindSegmented = (id, attr, onSelect) => {
    const group = $(id);
    const btns = [...group.querySelectorAll('button')];
    const select = (value, focus = false) => {
      group.dataset.value = value;
      for (const b of btns) {
        const on = b.dataset[attr] === value;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      }
      onSelect(value);
    };
    for (const b of btns) b.addEventListener('click', () => select(b.dataset[attr]));
    group.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const i = btns.findIndex((b) => b.dataset[attr] === group.dataset.value);
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      select(btns[(i + step + btns.length) % btns.length].dataset[attr], true);
    });
    return group;
  };

  // ── estilo de la forma (orgánico / cristal / coral)
  const styleGroup = bindSegmented('style', 'style', (style) => onStyle(style));

  // ── deslizadores
  const detail = $('detail');
  const detailOut = $('detail-out');
  detail.addEventListener('input', () => onDetail(Number(detail.value)));

  // ── color y transparencia del resultado
  const hue = $('hue');
  const sat = $('sat');
  const satOut = $('sat-out');
  const opacity = $('opacity');
  const opacityOut = $('opacity-out');
  const swatch = $('hue-swatch');
  const readLook = () => ({
    hue: Number(hue.value),
    sat: Number(sat.value) / 100,
    opacity: Number(opacity.value) / 100,
  });
  const paintSwatch = () => {
    const { hue: h, sat: s } = readLook();
    swatch.style.background = hsl(h, s);
  };
  hue.addEventListener('input', () => {
    // mover el tono con saturación 0 no cambiaría nada: se da algo de color
    if (Number(sat.value) === 0) {
      sat.value = '70';
      satOut.textContent = sat.value;
    }
    paintSwatch();
    onLook(readLook());
  });
  sat.addEventListener('input', () => {
    satOut.textContent = sat.value;
    paintSwatch();
    onLook(readLook());
  });
  opacity.addEventListener('input', () => {
    opacityOut.textContent = opacity.value;
    onLook(readLook());
  });
  paintSwatch();

  // ── giro por ejes (-100..100: velocidad y sentido)
  const axisIds = ['rot-x', 'rot-y', 'rot-z'];
  const readAxes = () => axisIds.map((id) => Number($(id).value));
  for (const id of axisIds) bindRange(id, null, () => onAxes(readAxes()));

  // ── luces
  const readLight = (i) => ({
    hue: Number($(`light${i}-hue`).value),
    sat: Number($(`light${i}-sat`).value) / 100,
    intensity: Number($(`light${i}-int`).value),
    az: Number($(`light${i}-az`).value),
    el: Number($(`light${i}-el`).value),
    orbit: Number($(`light${i}-orbit`).value),
    arc: Number($(`light${i}-arc`).value),
  });
  const readLights = () => [readLight(0), readLight(1)];
  const lightPos = [];
  const holdingLight = [false, false];
  window.addEventListener('pointerup', () => holdingLight.fill(false));
  window.addEventListener('pointercancel', () => holdingLight.fill(false));
  const paintLightSwatch = (i) => {
    const l = readLight(i);
    $(`light${i}-hue-swatch`).style.background = hsl(l.hue, l.sat);
  };
  for (const i of [0, 1]) {
    const changed = () => {
      paintLightSwatch(i);
      onLights(readLights());
    };
    const satCtl = bindRange(`light${i}-sat`, null, changed);
    $(`light${i}-hue`).addEventListener('input', () => {
      // igual que en la forma: mover el tono con saturación 0 da algo de color
      if (Number(satCtl.input.value) === 0) {
        satCtl.input.value = '70';
        satCtl.paint();
      }
      changed();
    });
    bindRange(`light${i}-int`, null, changed);
    lightPos[i] = {
      az: bindRange(`light${i}-az`, (v) => `${Math.round(v)}°`, changed),
      el: bindRange(`light${i}-el`, (v) => `${Math.round(v)}°`, changed),
    };
    bindRange(`light${i}-orbit`, null, changed);
    bindRange(`light${i}-arc`, null, changed);
    // mientras se sostiene un deslizador de posición, el movimiento de esa luz espera
    for (const el of [lightPos[i].az.input, lightPos[i].el.input]) {
      el.addEventListener('pointerdown', () => (holdingLight[i] = true));
    }
    paintLightSwatch(i);
  }

  // ── tiempo de vida
  const life = bindRange('life', (v) => formatLife(lifeFromSlider(v)), (v) => onLife(lifeFromSlider(v)));
  life.paint();

  // ── muerte del dibujo: cómo termina, trozos, partículas, desprendimiento, vuelo, remolino
  const deathKeys = ['chunk', 'size', 'detach', 'flight', 'swirl'];
  const deathMode = bindSegmented('death-mode', 'mode', () => onDeath(readDeath()));
  const readDeath = () => {
    const d = { mode: deathMode.dataset.value };
    for (const k of deathKeys) d[k] = Number($(`death-${k}`).value);
    return d;
  };
  for (const k of deathKeys) bindRange(`death-${k}`, null, () => onDeath(readDeath()));

  const brush = $('brush');
  const brushOut = $('brush-out');
  brush.addEventListener('input', () => {
    brushOut.textContent = brush.value;
    onBrush(Number(brush.value));
  });

  // ── sonido
  const soundBtn = $('sound-toggle');
  soundBtn.addEventListener('click', () => {
    const on = soundBtn.getAttribute('aria-pressed') !== 'true';
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.textContent = on ? 'sonido: encendido' : 'sonido: apagado';
    onSound(on);
  });
  const volume = bindRange('volume', null, (v) => onVolume(v / 100));

  // ── efectos (pestaña sonido): eq · metal · anillo · delay · reverb, uno a la vista.
  // Parten neutros (mezclas en 0, eq plano)
  const fxPanels = ['eq', 'metal', 'ring', 'delay', 'reverb'];
  bindSegmented('fx-pick', 'fx', (name) => {
    for (const n of fxPanels) $(`fx-${n}`).classList.toggle('is-active', n === name);
  });
  const num = (id) => Number($(id).value);
  const signed = (v) => (v > 0 ? `+${v}` : String(v));
  const delayTime = (v) => 0.03 * 40 ** (v / 100); // 30 ms … 1.2 s
  const verbSize = (v) => 0.4 * 25 ** (v / 100);   // 0.4 … 10 s
  // mientras se enlazan los controles, y durante "restablecer", no se avisa
  let fxReady = false;
  const emitFx = () => {
    if (fxReady) onFx?.(readFx());
  };
  const fxRanges = [
    ...[0, 1, 2, 3, 4].map((i) => bindRange(`fx-eq${i}`, (v) => `${signed(v)} dB`, emitFx)),
    bindRange('fx-metal-mix', null, emitFx),
    bindRange('fx-metal-res', null, emitFx),
    bindRange('fx-metal-tone', null, emitFx),
    bindRange('fx-metal-oct', signed, emitFx),
    bindRange('fx-ring-mix', null, emitFx),
    bindRange('fx-ring-oct', signed, emitFx),
    bindRange('fx-delay-mix', null, emitFx),
    bindRange('fx-delay-time', (v) => `${Math.round(delayTime(v) * 1000)} ms`, emitFx),
    bindRange('fx-delay-fb', null, emitFx),
    bindRange('fx-delay-tone', null, emitFx),
    bindRange('fx-verb-mix', null, emitFx),
    bindRange('fx-verb-size', (v) => `${verbSize(v).toFixed(1)} s`, emitFx),
    bindRange('fx-verb-tone', null, emitFx),
  ];
  const ringWave = bindSegmented('fx-ring-wave', 'wave', emitFx);
  // mezclas, resonancia y tonos van de 0 a 1; las octavas, en octavas; el eq, en dB
  function readFx() {
    return {
      eq: [0, 1, 2, 3, 4].map((i) => num(`fx-eq${i}`)),
      metal: {
        mix: num('fx-metal-mix') / 100,
        res: num('fx-metal-res') / 100,
        tone: num('fx-metal-tone') / 100,
        oct: num('fx-metal-oct'),
      },
      ring: { mix: num('fx-ring-mix') / 100, oct: num('fx-ring-oct'), wave: ringWave.dataset.value },
      delay: {
        mix: num('fx-delay-mix') / 100,
        time: delayTime(num('fx-delay-time')),
        fb: num('fx-delay-fb') / 100,
        toneHz: 600 * (16000 / 600) ** (num('fx-delay-tone') / 100),
      },
      reverb: {
        mix: num('fx-verb-mix') / 100,
        size: verbSize(num('fx-verb-size')),
        tone: num('fx-verb-tone') / 100,
      },
    };
  }
  // restablecer: todo a como suena sin efectos
  $('fx-reset').addEventListener('click', () => {
    fxReady = false;
    for (const r of fxRanges) {
      r.input.value = r.input.defaultValue;
      r.paint();
    }
    ringWave.querySelector('[data-wave="sine"]').click();
    fxReady = true;
    emitFx();
  });
  fxReady = true;
  // la nota a la que están afinados el metal y el anillo (la fija update)
  const fxNotes = { metal: $('fx-metal-note'), ring: $('fx-ring-note') };
  const fxNoteLast = { metal: '', ring: '' };

  // ── botones
  const pauseBtn = $('pause');
  pauseBtn.addEventListener('click', () => onPause());
  $('undo').addEventListener('click', () => onUndo());

  const popBtn = $('popout');
  popBtn.addEventListener('click', () => onPopout());

  // ── mantener para borrar
  const clearBtn = $('clear');
  let holdTimer = null;
  const startHold = () => {
    if (holdTimer) return;
    clearBtn.classList.add('is-holding');
    holdTimer = setTimeout(() => {
      holdTimer = null;
      onClear();
      // deja el relleno completo un instante y vuelve
      setTimeout(() => clearBtn.classList.remove('is-holding'), 140);
    }, HOLD_MS);
  };
  const cancelHold = () => {
    if (!holdTimer) return;
    clearTimeout(holdTimer);
    holdTimer = null;
    clearBtn.classList.remove('is-holding');
  };
  clearBtn.addEventListener('pointerdown', (e) => {
    if (e.button === 0) startHold();
  });
  clearBtn.addEventListener('pointerup', cancelHold);
  clearBtn.addEventListener('pointerleave', cancelHold);
  clearBtn.addEventListener('pointercancel', cancelHold);
  clearBtn.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      startHold();
    }
  });
  clearBtn.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') cancelHold();
  });
  clearBtn.addEventListener('blur', cancelHold);

  // ── forma
  const formView = $('form-view');
  const statPoints = $('stat-points');
  const statFaces = $('stat-faces');
  const statTris = $('stat-tris');
  let lastTris = '';
  let lastPoints = -1;
  let lastFaces = '';
  let lastEmpty = null;

  return {
    initial: {
      brush: Number(brush.value),
      life: lifeFromSlider(Number(life.input.value)),
      volume: Number(volume.input.value) / 100,
      death: readDeath(),
      fx: readFx(),
      detail: Number(detail.value),
      style: styleGroup.dataset.value,
      look: readLook(),
      axes: readAxes(),
      lights: readLights(),
    },

    readLights,

    // una luz arrastrada en la escena: se abre su pestaña y sus deslizadores la siguen
    showLight(i) {
      selectTab(i === 0 ? 'light-a' : 'light-b');
    },

    isHoldingLight(i) {
      return holdingLight[i];
    },

    setLightPosition(i, az, el) {
      const p = lightPos[i];
      p.az.input.value = String(az);
      p.el.input.value = String(el);
      p.az.paint();
      p.el.paint();
    },

    setDetailValue(v) {
      detailOut.textContent = String(v);
    },

    setPaused(p) {
      pauseBtn.textContent = p ? 'continuar' : 'pausar';
    },

    setPopoutOpen(open) {
      popBtn.textContent = open ? 'ventana abierta' : 'abrir en ventana';
    },

    markDrawn() {
      document.body.classList.add('has-drawn');
    },

    update(faces, { points, empty, triangles, notes, levels, tune }) {
      // la nota a la que se afinan el metalizador y el anillo (sigue a la cara)
      if (tune) {
        for (const k of ['metal', 'ring']) {
          if (tune[k] !== fxNoteLast[k]) {
            fxNoteLast[k] = tune[k];
            fxNotes[k].textContent = tune[k];
          }
        }
      }
      const trisTxt = triangles >= 10000 ? `${(triangles / 1000).toFixed(1)}k` : String(Math.round(triangles));
      if (trisTxt !== lastTris) {
        lastTris = trisTxt;
        statTris.textContent = trisTxt;
      }
      let inked = 0;
      for (let i = 0; i < faces.length; i++) {
        const f = faces[i];
        const r = rows[i];
        const L = r.last;
        if (f.ink > 0.002) inked++;

        if (f.role !== L.role) {
          L.role = f.role;
          r.role.textContent = ROLE_LABEL[f.role];
          // cambio de palabra con un fundido breve y algo de desenfoque
          if (!reducedMotion()) {
            r.role.animate(
              [
                { opacity: 0, filter: 'blur(3px)' },
                { opacity: 1, filter: 'blur(0px)' },
              ],
              { duration: 220, easing: EASE_OUT_CSS }
            );
          }
        }

        if (Math.abs(f.ink - L.ink) > 0.001) {
          L.ink = f.ink;
          r.fill.style.transform = `scaleX(${f.ink.toFixed(4)})`;
          const txt = `${Math.round(f.ink * 100)}%`;
          if (txt !== L.inkText) {
            L.inkText = txt;
            r.ink.textContent = txt;
          }
        }

        const act = Math.round(f.activity * 50) / 50;
        if (act !== L.act) {
          L.act = act;
          r.act.style.opacity = String(act * 0.35);
        }

        const back = f.facing < 0;
        if (back !== L.back) {
          L.back = back;
          r.li.classList.toggle('is-back', back);
        }

        if (f.drawing !== L.drawing) {
          L.drawing = f.drawing;
          r.li.classList.toggle('is-drawing', f.drawing);
        }

        if (notes && notes[i] !== L.note) {
          L.note = notes[i];
          r.note.textContent = notes[i];
        }
        const sounding = Boolean(levels && levels[i] > 0.04);
        if (sounding !== L.sounding) {
          L.sounding = sounding;
          r.li.classList.toggle('is-sounding', sounding);
        }
      }

      if (points !== lastPoints) {
        lastPoints = points;
        statPoints.textContent = String(points);
      }
      const facesTxt = `${inked}/4`;
      if (facesTxt !== lastFaces) {
        lastFaces = facesTxt;
        statFaces.textContent = facesTxt;
      }
      if (empty !== lastEmpty) {
        lastEmpty = empty;
        formView.classList.toggle('is-empty', empty);
      }
    },
  };
}
