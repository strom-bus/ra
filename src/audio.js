// Motor de sonido: atmosférico, casi todo a partir de ruido blanco. El sonido sigue a la
// geometría: sin forma hay silencio, y todo lo que suena se ve.
//
// Cadena: fuentes (viento, bandas de las caras, retumbe, oscilador) → bitcrusher → estilo →
// saturación → filtros → Leslie → autopan → reverb → compuerta → efectos → limitador.
// El polvo, las ramas y las explosiones entran antes de la compuerta; el trazo, después.
//
// Cada control de la interfaz es un control clásico de sintetizador:
//
//   base            ruido blanco estéreo, como viento (paso bajo suave). Solo suena si hay
//                   forma: su nivel sigue a la geometría
//   caras I–IV      una banda resonante del ruido por cara, afinadas en quintas y octavas.
//                   Suena según su tinta y cuánto mira hacia ti; "arriba" sube una
//                   octava y "abajo" baja una (al girar, el acorde cambia)
//   trazo (dibujar) violento: ruido con su propia cadena cruda (saturación fuerte y el
//                   bitcrusher del detalle). La velocidad lo es todo: lento, casi nada;
//                   rápido, un rugido brillante que sube de golpe; quieto, se corta. Cada
//                   quiebre brusco del trazo es un latigazo de ruido. No pasa por la
//                   compuerta: el trazo se ve desde el primer punto y suena desde ahí
//   trazo (cara)    cada cara tiene su voz: I grave (paso bajo, un rugido), II nasal
//                   (pasabanda), III fina (paso alto, un raspado), IV silbido afinado.
//                   En el centro de la cara, su voz pura; hacia una arista el filtro se
//                   abre y resuena, y la voz se funde con la de la cara del otro lado
//   trazo → fondo   el trazo no va encima del fondo: lo excita. Con su velocidad hincha el
//                   viento y el retumbe, empuja la saturación y acentúa la banda de su
//                   cara. Con forma a la vista, el ruido del trazo entra al fondo (toma el
//                   carácter del estilo); sin forma, suena directo
//   trazo (grosor)  filtro paso alto del fondo: trazo fino, sonido delgado; grueso, con
//                   cuerpo (y en el trazo mismo: más grueso, banda más ancha)
//   tono            la nota base (escala pentatónica)
//   saturación      resonancia de las bandas (de soplo a tono) + saturación (drive)
//   opacidad        reverb: cuanto más transparente, más mojado
//   estilo          el carácter del fondo, que el trazo empuja:
//     orgánico      cálido; su filtro se abre cuanto más forma hay y con el trazo
//                   (en el código, la clave de este estilo es 'organic')
//     cristal       un resonador de peine en la nota del fondo, que resuena más cuanto más
//                   forma hay, y el coro: un acorde abierto de resonancias muy finas,
//                   afinado a la cara que se dibuja. Quieto, apenas suena; el trazo lo
//                   hincha, sus graves florecen y su cola es larga. Al cambiar de cara, un
//                   acorde se funde en el otro (nunca se desliza). Aquí la velocidad del
//                   trazo no sube el tono: un tono que sube con la velocidad suena a motor
//     coral         crepitar, más denso cuantas más ramas vivas; el trazo lo acelera y lo
//                   espesa
//   detalle         al máximo, limpio; al bajar entra un oscilador y un bitcrusher
//   giro X, Y, Z    LFO: barrido del filtro paso bajo · autopan · vibrato de las bandas
//   luz A / luz B   Leslie de dos rotores: A es la bocina (agudos), B el tambor (graves).
//                   órbita = velocidad del rotor (con inercia) · posición = paneo y brillo
//                   color = formante · intensidad = nivel
//   vida            largo de la reverb y de las envolventes
//   muerte          lo que se desprende suena en ese instante, según el estilo:
//     orgánico      granos de ruido afinados a la nota de su cara, panoramizados donde
//                   está el trozo y siguiendo su viaje
//       final       deriva: granos que se alejan · explosión: chasquidos que caen de tono
//                   al salir · implosión: crecen al revés, suben de tono hacia el centro y
//                   se cortan al llegar
//       trozos      más grandes: menos sucesos, más graves, rodadas de varios granos
//       partículas  finas: agudas y afinadas · gruesas: graves y con más ruido
//       desprende   lento: granos que aparecen despacio · rápido: chasquidos
//       vuelo       cuánto dura cada grano y cuánto recorre en el estéreo
//       remolino    vibrato y giro en el estéreo de todo el polvo
//     coral         cada rama que se suelta, según su tamaño: las ramitas de la punta (la
//                   rama adelgaza), un tic tenue y afinado; una rama que desaparece, un
//                   quiebre seco y explosivo (estallido, cuerpo corto, astillas) con su
//                   cola de reverb
//     cristal       cada trozo revienta como una explosión a lo lejos, todo ruido y afinada
//                   a su cara, y nunca dos iguales: lejana (golpe, retumbe, ecos), golpe
//                   (cañonazo hondo con ecos de cañón), trueno (estalla y rueda), derrumbe
//                   (estalla y caen escombros), cadena (varias encadenadas). Cada una a su
//                   distancia (cerca: seca y con crack; lejos: oscura, blanda, mojada) y
//                   con su intensidad (a veces, una enorme). Los trozos grandes, más
//                   dramáticas; los granos sueltos, un estallido chico. "trozos" y
//                   "partículas" las hacen más grandes y más graves
//   masa            cuanto más grande la forma, más retumbe grave
//   nube            el polvo que vuela suena mientras se ve: su nivel sigue a las
//                   partículas visibles y su paneo a dónde están. Con forma a la vista,
//                   el polvo se aparta (baja) para que se oiga el fondo de cada estilo
//   compuerta       solo hay sonido si hay forma o partículas a la vista (el trazo, mientras
//                   se dibuja, va aparte). Se abre con un fundido al aparecer forma y se
//                   cierra con otro cuando se apaga la última partícula; también corta la
//                   cola de la reverb
//   efectos         (pestaña sonido) después de la compuerta y antes del limitador: por
//                   ellos pasa todo, fondo, trazo y muertes. Parten neutros (mezclas en 0,
//                   eq plano): suena igual que sin ellos.
//                   metal: un peine resonante afinado a la nota de la cara que se dibuja
//                   (o la última); al cambiar de cara, un peine se funde en otro ·
//                   anillo: modulación en anillo, afinada igual · delay: de ida y vuelta
//                   en el estéreo, con la repetición algo saturada · reverb: una propia ·
//                   eq: cinco bandas, al final, para dar forma a todo
//
// Lo que lee la imagen:
//   level (0..1)     la amplitud de salida: la forma "respira" con ella
//   strokeV (0..1)   la violencia del trazo en este cuadro: el sacudón de la forma
//   violence (0..1)  lo mismo, sostenida medio segundo: el zoom a la forma

const NOTE_NAMES = ['do', 'do#', 're', 're#', 'mi', 'fa', 'fa#', 'sol', 'sol#', 'la', 'la#', 'si'];
const PENTA = [0, 2, 4, 7, 9];
const FACE_HARM = [2, 3, 4, 6]; // octava, quinta, doble octava, quinta: un acorde abierto
const ROLE_MUL = { top: 2, side: 1, bottom: 0.5 };
const MAX_ROT = 0.6; // rad/s del giro con el deslizador al 100
const GRAIN_RATIOS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2]; // grados pentatónicos sobre la nota de la cara
const SNAP_LEVEL = 0.5;  // nivel del quiebre de las ramas del coral
const BOOM_LEVEL = 0.55; // nivel de las explosiones lejanas del cristal
// el coro del cristal: razón sobre la raíz de la cara, nivel, Q (raíz grave, quinta, octavas)
const CHOIR = [
  [0.5, 1, 40], [1, 0.9, 50], [1.5, 0.7, 60], [2, 0.6, 70],
  [3, 0.45, 80], [4, 0.35, 90], [6, 0.25, 100], [8, 0.2, 110],
];
const CHOIR_K = 18; // compensa lo poco que deja pasar un filtro tan fino
const CHOIR_REG = [55, 82, 110, 147]; // registro de la raíz por cara: I la más honda … IV la más alta
// lleva una frecuencia a la octava [lo, 2·lo): conserva la nota, cambia el registro
const fold = (f, lo) => {
  while (f >= 2 * lo) f /= 2;
  while (f < lo) f *= 2;
  return f;
};
// lo mismo en tres octavas [lo, 8·lo): las notas de las caras caben tal cual
const fold3 = (f, lo) => {
  while (f >= 8 * lo) f /= 2;
  while (f < lo) f *= 2;
  return f;
};
// la voz de cada cara en el trazo: filtro, dónde se sienta respecto de la nota de la cara,
// resonancia (en dB para paso bajo/alto), techo y un ajuste de nivel a oído
const FACE_VOICE = [
  { type: 'lowpass', mul: 1.5, q: 3, max: 6000, trim: 1.3 },   // I: grave, un rugido
  { type: 'bandpass', mul: 1, q: 3, max: 8000, trim: 1 },      // II: nasal, una voz
  { type: 'highpass', mul: 4, q: 2, max: 7000, trim: 0.75 },   // III: fina, un raspado
  { type: 'bandpass', mul: 1, q: 16, max: 7000, trim: 1.6 },   // IV: silbido afinado
];
// 0 hasta a, 1 desde b, y entre medio una curva suave
const smooth01 = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Los procesadores que Web Audio no trae (corren en el hilo de audio).
const WORKLET_SRC = `
// bitcrusher: menos bits y menos muestras por segundo, con mezcla
class RaCrusher extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'bits', defaultValue: 16, minValue: 1, maxValue: 16 },
      { name: 'down', defaultValue: 1, minValue: 1, maxValue: 64 },
      { name: 'mix', defaultValue: 0, minValue: 0, maxValue: 1 },
    ];
  }
  constructor() {
    super();
    this.phase = [0, 0];
    this.hold = [0, 0];
  }
  process(inputs, outputs, params) {
    const input = inputs[0];
    const output = outputs[0];
    const step = Math.pow(0.5, params.bits[0] - 1);
    const pre = 5; // el ruido es suave: se amplifica antes de cuantizar y se baja después
    const down = params.down[0];
    const mix = params.mix[0];
    for (let c = 0; c < output.length; c++) {
      const i = input[c] || input[0];
      const o = output[c];
      if (!i) { o.fill(0); continue; }
      for (let n = 0; n < o.length; n++) {
        this.phase[c] += 1;
        if (this.phase[c] >= down) {
          this.phase[c] -= down;
          this.hold[c] = (step * Math.round((i[n] * pre) / step)) / pre;
        }
        o[n] = i[n] * (1 - mix) + this.hold[c] * mix;
      }
    }
    return true;
  }
}
registerProcessor('ra-crusher', RaCrusher);

// metalizador: un peine resonante (con un paso bajo en su lazo) afinado a una nota. Al
// cambiar de nota, otro peine toma la nueva y los dos se funden (sin deslizar el tono).
// Va aquí porque un retardo nativo dentro de un lazo no baja de 128 muestras (~375 Hz)
class RaMetal extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'feedback', defaultValue: 0.85, minValue: 0, maxValue: 0.985 },
      { name: 'damp', defaultValue: 0.4, minValue: 0, maxValue: 0.95 },
    ];
  }
  constructor() {
    super();
    this.N = 8192;
    this.buf = [0, 1].map(() => [new Float32Array(this.N), new Float32Array(this.N)]);
    this.lp = [[0, 0], [0, 0]];
    this.len = [sampleRate / 220, sampleRate / 220];
    this.cur = 0;
    this.fade = 1;
    this.w = 0;
    this.port.onmessage = (e) => {
      const L = Math.min(this.N - 2, Math.max(2, sampleRate / e.data.freq));
      if (Math.abs(L - this.len[this.cur]) < 0.01) return;
      const next = 1 - this.cur;
      this.len[next] = L;
      this.buf[next][0].fill(0);
      this.buf[next][1].fill(0);
      this.lp[next] = [0, 0];
      this.cur = next;
      this.fade = 0;
    };
  }
  process(inputs, outputs, params) {
    const input = inputs[0];
    const output = outputs[0];
    const fb = params.feedback[0];
    const a = 1 - params.damp[0];
    const norm = Math.sqrt(1 - fb * fb * 0.9); // la resonancia no cambia el nivel (en ruido)
    const N = this.N;
    const step = 1 / (0.05 * sampleRate); // fundido de 50 ms entre peines
    const n = output[0].length;
    for (let i = 0; i < n; i++) {
      const w = (this.w + i) % N;
      const gIn = this.fade;
      for (let c = 0; c < output.length; c++) {
        const x = input.length ? (input[c] || input[0])[i] : 0;
        let o = 0;
        for (let k = 0; k < 2; k++) {
          const g = k === this.cur ? gIn : 1 - gIn;
          if (g <= 0) continue;
          const b = this.buf[k][c];
          const r = w - this.len[k] + N;
          const i0 = Math.floor(r);
          const f = r - i0;
          const d = b[i0 % N] * (1 - f) + b[(i0 + 1) % N] * f;
          this.lp[k][c] += a * (d - this.lp[k][c]);
          const y = x + fb * this.lp[k][c];
          b[w] = y;
          o += g * y;
        }
        output[c][i] = o * norm;
      }
      if (this.fade < 1) this.fade = Math.min(1, this.fade + step);
    }
    this.w = (this.w + n) % N;
    return true;
  }
}
registerProcessor('ra-metal', RaMetal);
`;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function noteName(freq) {
  const m = Math.round(69 + 12 * Math.log2(freq / 440));
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.starting = null;
    this.enabled = true;
    this.volume = 0.6;
    this.level = 0;

    // parámetros (se guardan aunque el audio no haya arrancado)
    this.form = { style: 'organic', detail: 7, look: { hue: 200, sat: 0, opacity: 1 } };
    this.life = 30000;
    this.death = { mode: 'drift', chunk: 44, size: 50, detach: 50, flight: 50, swirl: 25 };
    this.presence = 0; // cuánta forma hay (0 nada … 1 mucha): el fondo la sigue
    this._lastBed = 0;
    this._lastGate = 0;
    this.brushPx = 14;
    this.lights = null;
    this.f0 = 110;

    this.faceNotes = ['—', '—', '—', '—'];
    this.faceLevels = [0, 0, 0, 0];
    this._faceRole = ['side', 'side', 'side', 'side'];
    this._stroke = { active: false, face: 0, speed: 0, u: 0.5, pressure: 0.5, width: 14, t: 0, anchor: null, dir: null, edge: 0, neighbor: -1 };
    this._snapBudget = 0;
    this._lastBrush = 0;
    this._lastCrack = 0;
    this.violence = 0;
    this._violHold = 0;
    this.strokeV = 0; // violencia del trazo en este cuadro (0..1)
    this._grainBudget = 0;
    this._boomBudget = 0;
    this._fxFace = -1; // la cara a la que se afinan los efectos (la que se dibuja, o la última)
    this._fxNote = 0;
    this.fxTune = null; // { metal, ring }: nombres de nota, para la interfaz
    this.fxParams = null;
    this._last = new Map();
    this._updateNotes();
  }

  // ───────────────────────────── arranque

  // Los navegadores exigen un gesto del usuario para arrancar el audio.
  start() {
    if (this.ready || this.starting) return this.starting;
    this.starting = this._build().catch((err) => {
      console.warn('sonido: no se pudo arrancar', err);
      this.starting = null;
    });
    return this.starting;
  }

  async _build() {
    // 'interactive': el búfer más corto que permite el sistema (el sonido llega con la imagen)
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    if (ctx.state === 'suspended') ctx.resume();
    let crusher;
    try {
      const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      crusher = new AudioWorkletNode(ctx, 'ra-crusher', { outputChannelCount: [2] });
      this.brushCrush = new AudioWorkletNode(ctx, 'ra-crusher', { outputChannelCount: [2] });
      this.metalNode = new AudioWorkletNode(ctx, 'ra-metal', { outputChannelCount: [2] });
    } catch {
      // sin worklets: sin bitcrusher y sin metalizador
      crusher = null;
      this.brushCrush = null;
      this.metalNode = null;
    }

    const g = (v = 1) => {
      const n = ctx.createGain();
      n.gain.value = v;
      return n;
    };
    const bq = (type, freq, Q = 0.707, gain = 0) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = Q;
      f.gain.value = gain;
      return f;
    };
    const lfo = () => {
      const o = ctx.createOscillator();
      o.frequency.value = 0;
      o.start();
      return o;
    };

    // ── fuentes
    const sr = ctx.sampleRate;
    const noiseBuf = ctx.createBuffer(2, sr * 4, sr);
    for (let c = 0; c < 2; c++) {
      const d = noiseBuf.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = noiseBuf;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    noise.start();

    const preMix = g(1);
    // el fondo (viento, retumbe, oscilador) solo existe si hay forma
    this.bed = g(0);
    this.bed.connect(preMix);

    // viento de base
    this.wash = bq('lowpass', 700, 0.5);
    this.washGain = g(0.16);
    noise.connect(this.wash).connect(this.washGain).connect(this.bed);

    // una banda resonante por cara
    this.bands = FACE_HARM.map(() => {
      const filter = bq('bandpass', 220, 4);
      const gain = g(0);
      noise.connect(filter).connect(gain).connect(preMix);
      return { filter, gain };
    });

    // trazo: banda de ruido → envolvente de velocidad → (latigazos) → saturación → crusher
    // (se conecta a la salida más abajo, después de la compuerta)
    this.brush = { gain: g(0), pan: ctx.createStereoPanner() };
    // una voz por cara; suenan la de la cara y, cerca de una arista, la de la vecina
    this.brushVoices = FACE_VOICE.map((fv) => {
      const filter = bq(fv.type, 800, fv.q);
      const gain = g(0);
      noise.connect(filter).connect(gain).connect(this.brush.gain);
      return { filter, gain };
    });
    this.brushSum = g(1);
    this.brushDrive = g(1); // pre-ganancia de la saturación: sube con la velocidad
    this.brushShaper = ctx.createWaveShaper();
    this.brushShaper.oversample = '4x';
    {
      const curve = new Float32Array(4096);
      const k = Math.tanh(2.5);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(2.5 * ((i / (curve.length - 1)) * 2 - 1)) / k;
      this.brushShaper.curve = curve;
    }
    this.brush.gain.connect(this.brushSum);

    // retumbe de la masa
    this.rumble = bq('lowpass', 95, 0.9);
    this.rumbleGain = g(0);
    noise.connect(this.rumble).connect(this.rumbleGain).connect(this.bed);

    // oscilador del low poly
    this.oscs = [-8, 8].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = cents;
      o.start();
      return o;
    });
    this.sub = ctx.createOscillator();
    this.sub.type = 'sine';
    this.sub.start();
    this.oscFilter = bq('lowpass', 1600, 0.8);
    this.oscGain = g(0);
    for (const o of this.oscs) o.connect(this.oscFilter);
    const subGain = g(0.6);
    this.sub.connect(subGain).connect(this.oscFilter);
    this.oscFilter.connect(this.oscGain).connect(this.bed);

    // ── bitcrusher (detalle)
    this.crusher = crusher;
    const styleIn = g(1);
    if (crusher) preMix.connect(crusher).connect(styleIn);
    else preMix.connect(styleIn);

    // ── estilo
    const styleOut = g(1);
    // orgánico (clave 'organic'): cálido y redondo
    this.gOrganic = g(1);
    this.organicLp = bq('lowpass', 900, 0.6);
    styleIn.connect(bq('lowshelf', 220, 0.7, 5)).connect(this.organicLp).connect(this.gOrganic).connect(styleOut);
    // cristal: resonador de peine (metálico) en la nota del fondo. Es un retardo en un
    // lazo, así que no baja de 128 muestras: su tono no pasa de unos 375 Hz
    this.gCrystal = g(0);
    this.comb = ctx.createDelay(0.05);
    this.comb.delayTime.value = 0.004;
    this.combFb = g(0.6);
    styleIn.connect(g(0.32)).connect(this.comb);
    this.comb.connect(this.combFb).connect(this.comb);
    this.comb.connect(bq('highpass', 260, 0.7)).connect(this.gCrystal).connect(styleOut);
    styleIn.connect(g(0.25)).connect(this.gCrystal);
    // cristal: el coro, resonancias finísimas sobre el ruido que forman un acorde abierto
    // afinado a la cara. El trazo lo hincha; los graves florecen más lento (su filtro es
    // más fino). Son dos juegos: al cambiar de cara, un acorde se funde en el otro, sin
    // deslizarse. Se conecta más abajo, después del paso alto del grosor: suena grande
    // con cualquier pincel
    this.choir = g(0);
    this.choirBanks = [0, 1].map(() => {
      const out = g(0);
      out.connect(this.choir);
      const voices = CHOIR.map(([ratio, lvl, q], k) => {
        const filter = bq('bandpass', 200 * ratio, q);
        const gain = g(0);
        const pan = ctx.createStereoPanner();
        pan.pan.value = (k % 2 ? 1 : -1) * (0.15 + (0.6 * k) / CHOIR.length);
        noise.connect(filter).connect(gain).connect(pan).connect(out);
        return { filter, gain, ratio, lvl, q };
      });
      return { out, voices, face: -2, offT: -10 };
    });
    this.choirBank = 0;
    this._choirLastT = -10;
    // coral: crepitar poroso (el ruido pasa por una compuerta de chasquidos)
    this.gCoral = g(0);
    const crackleBuf = ctx.createBuffer(1, sr * 3, sr);
    {
      const d = crackleBuf.getChannelData(0);
      const count = 3 * 42;
      for (let k = 0; k < count; k++) {
        const at = Math.floor(Math.random() * d.length);
        const amp = Math.random() ** 2;
        const decay = sr * (0.002 + Math.random() * 0.012);
        for (let i = 0; i < decay * 5 && at + i < d.length; i++) d[at + i] += amp * Math.exp(-i / decay);
      }
    }
    const crackle = ctx.createBufferSource();
    this.crackle = crackle;
    crackle.buffer = crackleBuf;
    crackle.loop = true;
    crackle.start();
    const crackleGate = g(0.08);
    this.crackleDepth = g(2.4);
    crackle.connect(this.crackleDepth).connect(crackleGate.gain);
    styleIn.connect(crackleGate).connect(bq('bandpass', 1900, 0.55)).connect(g(2.2)).connect(this.gCoral).connect(styleOut);

    // ── drive (saturación) y filtros
    this.drive = ctx.createWaveShaper();
    this.drive.oversample = '2x';
    this.driveMakeup = g(1.3);
    this.hp = bq('highpass', 40, 0.6);
    this.lp = bq('lowpass', 9000, 0.6);
    this.driveIn = g(1); // el trazo empuja la saturación
    styleOut.connect(this.driveIn).connect(this.drive).connect(this.driveMakeup).connect(this.hp).connect(this.lp);
    this.choir.connect(this.lp); // el coro del cristal, después del paso alto

    // ── Leslie: tambor (luz B, graves) y bocina (luz A, agudos)
    const lesOut = g(1);
    const makeRotor = (input, { amDepth, dopDepth }) => {
      const delay = ctx.createDelay(0.05);
      delay.delayTime.value = 0.005;
      const split = ctx.createChannelSplitter(2);
      const merge = ctx.createChannelMerger(2);
      const gl = g(1);
      const gr = g(1);
      input.connect(delay).connect(split);
      split.connect(gl, 0);
      split.connect(gr, 1);
      gl.connect(merge, 0, 0);
      gr.connect(merge, 0, 1);
      const osc = lfo();
      const amL = g(0);
      const amR = g(0);
      const dop = g(0);
      osc.connect(amL).connect(gl.gain);
      osc.connect(amR).connect(gr.gain);
      osc.connect(dop).connect(delay.delayTime);
      const tone = bq('peaking', 1000, 1.2, 0);
      const shelf = bq('highshelf', 3000, 0.7, 0);
      const level = g(0.8);
      const pan = ctx.createStereoPanner();
      merge.connect(tone).connect(shelf).connect(level).connect(pan).connect(lesOut);
      return { osc, amL, amR, dop, tone, shelf, level, pan, amDepth, dopDepth, rate: 0 };
    };
    const drumIn = bq('lowpass', 800, 0.6);
    const hornIn = bq('highpass', 800, 0.6);
    this.lp.connect(drumIn);
    this.lp.connect(hornIn);
    const drumIn2 = bq('lowpass', 800, 0.6);
    const hornIn2 = bq('highpass', 800, 0.6);
    drumIn.connect(drumIn2);
    hornIn.connect(hornIn2);
    this.horn = makeRotor(hornIn2, { amDepth: 0.45, dopDepth: 0.0006 }); // luz A
    this.drum = makeRotor(drumIn2, { amDepth: 0.3, dopDepth: 0.0003 });  // luz B

    // ── autopan, reverb, salida
    this.autopan = ctx.createStereoPanner();
    lesOut.connect(this.autopan);
    this.dry = g(0.8);
    this.wet = g(0.3);
    this.master = g(0);
    this.autopan.connect(this.dry).connect(this.master);
    this.autopan.connect(this.wet);
    this.verbs = [0, 1].map(() => {
      const conv = ctx.createConvolver();
      const gain = g(0);
      this.wet.connect(conv).connect(gain).connect(this.master);
      return { conv, gain };
    });
    this.verbActive = 0;
    this.choir.connect(g(0.4)).connect(this.wet); // el coro, además, florece en la reverb

    // polvo: los granos pasan por el remolino (vibrato con un retardo modulado y giro
    // en el estéreo); los golpes de la explosión y la implosión, directo
    this.grainBus = g(1);
    this.swirlDelay = ctx.createDelay(0.05);
    this.swirlDelay.delayTime.value = 0.004;
    this.swirlPan = ctx.createStereoPanner();
    this.grainOut = g(1);
    this.grainBus.connect(this.swirlDelay).connect(this.swirlPan).connect(this.grainOut);
    this.grainOut.connect(this.master);
    this.grainOut.connect(g(0.8)).connect(this.wet);
    this.swirlVib = lfo();
    this.swirlVibDepth = g(0);
    this.swirlVib.connect(this.swirlVibDepth).connect(this.swirlDelay.delayTime);
    this.swirlSpin = lfo();
    this.swirlSpinDepth = g(0);
    this.swirlSpin.connect(this.swirlSpinDepth).connect(this.swirlPan.pan);

    // quiebres de las ramas del coral: no se apartan como el polvo
    this.snapBus = g(1);
    this.snapBus.connect(this.master);
    this.snapBus.connect(g(0.6)).connect(this.wet); // el golpe seco, con su cola de reverb
    // explosiones lejanas del cristal: saturadas (para que el grave se oiga también en
    // parlantes chicos), sin agudos (la distancia se los come) y casi todo reverb
    this.boomBus = g(1);
    const boomDrive = ctx.createWaveShaper();
    boomDrive.oversample = '4x';
    {
      const curve = new Float32Array(2048);
      const k = Math.tanh(2.5);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(2.5 * ((i / (curve.length - 1)) * 2 - 1)) / k;
      boomDrive.curve = curve;
    }
    this.boomOut = g(0.33);
    this.boomBus
      .connect(g(1.5))
      .connect(boomDrive)
      .connect(bq('highpass', 35, 0.7))
      .connect(bq('lowpass', 2400, 0.6))
      .connect(this.boomOut);
    this.boomOut.connect(this.master);
    this.boomOut.connect(g(1.2)).connect(this.wet);

    // nube: el polvo que vuela, mientras se ve
    this.cloud = { filter: bq('bandpass', 3000, 1.3), gain: g(0), pan: ctx.createStereoPanner() };
    noise.connect(this.cloud.filter).connect(this.cloud.gain).connect(this.cloud.pan).connect(this.grainBus);

    // ── salida: compuerta → efectos → ganancia → limitador
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this._buf = new Float32Array(this.analyser.fftSize);
    const trim = g(2);
    this.gate = g(0);
    const fxIn = g(1); // aquí se juntan el fondo (tras la compuerta) y el trazo
    this.master.connect(this.gate).connect(fxIn);
    this._buildFx(ctx, fxIn, g, bq).connect(trim);
    trim.connect(limiter).connect(this.analyser).connect(ctx.destination);

    // el trazo entra después de la compuerta (con su propio volumen); su reverb sí pasa
    // por ella: el espacio aparece cuando hay forma
    this.brushVol = g(0);
    let brushChain = this.brushSum.connect(this.brushDrive).connect(this.brushShaper);
    if (this.brushCrush) brushChain = brushChain.connect(this.brushCrush);
    // una parte directa (después de la compuerta: suena desde el primer punto) y otra que
    // entra al fondo y toma el carácter del estilo; con forma a la vista, pesa la segunda
    this.brushDirect = g(1);
    this.brushToStyle = g(0);
    brushChain.connect(g(0.5)).connect(this.brush.pan);
    this.brush.pan.connect(this.brushDirect).connect(this.brushVol).connect(fxIn);
    this.brush.pan.connect(this.brushToStyle).connect(styleIn);

    // ── LFO del giro
    this.lfoX = lfo();
    this.lfoXDepth = g(0);
    this.lfoX.connect(this.lfoXDepth).connect(this.lp.detune);
    this.lfoY = lfo();
    this.lfoYDepth = g(0);
    this.lfoY.connect(this.lfoYDepth).connect(this.autopan.pan);
    this.lfoZ = lfo();
    this.lfoZDepth = g(0);
    this.lfoZ.connect(this.lfoZDepth);
    for (const b of this.bands) this.lfoZDepth.connect(b.filter.detune);
    for (const o of this.oscs) this.lfoZDepth.connect(o.detune);

    this.ready = true;
    this._applyAll();
    this._applyFx();
    this._setVerb(true);
    this._glide(this.master.gain, this.enabled ? this.volume : 0, 1.2); // entra despacio
    this._glide(this.brushVol.gain, this.enabled ? this.volume : 0, 0.05);
  }

  // ───────────────────────────── controles

  setEnabled(on) {
    this.enabled = on;
    if (!this.ready) return;
    if (on && this.ctx.state === 'suspended') this.ctx.resume();
    this._glide(this.master.gain, on ? this.volume : 0, 0.25);
    this._glide(this.brushVol.gain, on ? this.volume : 0, 0.05);
  }

  setVolume(v) {
    this.volume = v;
    if (this.ready && this.enabled) {
      this._glide(this.master.gain, v, 0.08);
      this._glide(this.brushVol.gain, v, 0.08);
    }
  }

  // efectos de la pestaña sonido (ver ui.readFx)
  setFx(p) {
    this.fxParams = p;
    if (this.ready) this._applyFx();
  }

  setForm({ style, detail, look }) {
    if (style) this.form.style = style;
    if (detail !== undefined) this.form.detail = detail;
    if (look) this.form.look = { ...this.form.look, ...look };
    this._updateNotes();
    if (this.ready) this._applyForm();
  }

  setLife(ms) {
    this.life = ms;
    if (!this.ready) return;
    clearTimeout(this._verbTimer);
    this._verbTimer = setTimeout(() => this._setVerb(), 250);
  }

  setBrush(px) {
    this.brushPx = px;
    if (this.ready) this._applyBrush();
  }

  setLights(states) {
    this.lights = states;
    if (this.ready) this._applyLights();
  }

  setDeath(d) {
    this.death = { ...this.death, ...d };
    if (this.ready) this._applyDeath();
  }

  // ── trazo
  strokeStart(face) {
    const s = this._stroke;
    s.active = true;
    s.face = face;
    s.speed = 0;
    s.anchor = null;
    s.dir = null;
  }

  strokePoint(face, p) {
    const s = this._stroke;
    if (face !== s.face) s.anchor = null;
    s.face = face;
    s.speed = p.speed;
    s.u = p.u;
    s.pressure = p.pressure ?? 0.5;
    s.width = p.width;
    s.t = this.ctx ? this.ctx.currentTime : 0;
    s.edge = p.edge ?? 0;
    s.neighbor = p.neighbor ?? -1;
    this._turn(p.u, p.v ?? 0.5);
  }

  // Quiebres del trazo: un giro brusco suena como un latigazo de ruido, más fuerte cuanto
  // más cerrado el ángulo y más rápido el trazo.
  _turn(u, v) {
    const s = this._stroke;
    if (!s.anchor) {
      s.anchor = [u, v];
      s.dir = null;
      return;
    }
    const dx = u - s.anchor[0];
    const dy = v - s.anchor[1];
    const d = Math.hypot(dx, dy);
    if (d < 0.025) return;
    const dir = [dx / d, dy / d];
    s.anchor = [u, v];
    if (s.dir) {
      const angle = Math.acos(Math.max(-1, Math.min(1, dir[0] * s.dir[0] + dir[1] * s.dir[1])));
      const sharp = clamp01((angle - 1.0) / 1.6); // desde ~57°; vuelta atrás, el máximo
      const sp = clamp01(s.speed / 1.2);
      if (sharp > 0 && sp > 0.15) this._crack(sharp * (0.4 + 0.6 * sp));
    }
    s.dir = dir;
  }

  // el latigazo: un golpe corto de ruido en la cadena del trazo (k 0..1: cuánto)
  _crack(k) {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (now - this._lastCrack < 0.04) return;
    this._lastCrack = now;
    this.violence = Math.max(this.violence, 0.55 + 0.45 * k);
    this._violHold = now + 0.5;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = Math.min(9000, this._bandFreq(this._stroke.face) * (3 + 4 * k));
    f.Q.value = 0.8;
    const G = ctx.createGain();
    const dur = 0.025 + 0.05 * k;
    G.gain.setValueAtTime(0, now);
    G.gain.linearRampToValueAtTime(0.5 + 1.3 * k, now + 0.0015);
    G.gain.setTargetAtTime(0, now + 0.003, dur * 0.35);
    src.connect(f).connect(G).connect(this.brushSum);
    src.onended = () => G.disconnect();
    src.start(now, Math.random() * 3.5, dur * 2 + 0.05);
  }

  strokeEnd() {
    this._stroke.active = false;
  }

  // ── muerte
  // Trozos que se desprenden en este cuadro (orgánico y cristal; el coral va por branches).
  // pieces: [{ n (granos), face, x, y (pantalla, -1..1), key }] · tiempos del polvo en ms
  dust(pieces, { dustMs, breakMs = 150, style = 'organic' }) {
    if (!this.ready || !this.enabled || !pieces.length) return;
    if (style === 'crystal') return this._shatter(pieces, breakMs);
    const now = this.ctx.currentTime;
    const { mode, size, chunk, detach } = this.death;
    const sizeK = size / 100;     // 0 finas … 1 gruesas
    const chunkK = chunk / 100;   // 0 granos sueltos … 1 trozos grandes
    const detK = detach / 100;    // 0 lento … 1 rápido
    const flight = dustMs / 1000;
    // desprenderse lento: el grano aparece (300 ms); rápido: un chasquido (2 ms)
    const attack = 0.002 * 150 ** (1 - detK);
    const tail = Math.min(2.5, Math.max(0.05, flight * 0.2)) * (0.6 + 0.8 * sizeK);
    // finas: hasta 2.6 octavas arriba de la cara; gruesas y en trozos grandes, abajo
    const octave = 2.6 - sizeK * 3 - chunkK * 1.2;
    // un trozo se desmorona: sus granos caen uno tras otro
    const gap = 0.012 + (1 - detK) * 0.09;
    for (const pc of pieces) {
      if (this._grainBudget < 1) break;
      const base = this._bandFreq(pc.face) * GRAIN_RATIOS[(Math.random() * GRAIN_RATIOS.length) | 0];
      const f0 = base * 2 ** Math.round(octave + (Math.random() - 0.5) * 1.4);
      let grains = Math.min(6, 1 + Math.floor(Math.log2(1 + pc.n) * (0.5 + chunkK * 1.5)));
      if (mode === 'implosion') grains = Math.min(grains, 2); // cada grano ya es largo
      // el nivel sigue al tamaño del trozo
      const amp = (0.05 + 0.08 * Math.min(1, Math.sqrt(pc.n) / 4)) / Math.sqrt(grains);
      for (let j = 0; j < grains && this._grainBudget >= 1; j++) {
        this._grainBudget -= 1;
        const f = Math.min(9500, Math.max(70, f0 * (j ? GRAIN_RATIOS[(Math.random() * 4) | 0] : 1)));
        this._grain({
          at: now + j * gap * (0.6 + 0.8 * Math.random()) + Math.random() * 0.02,
          f,
          Q: (3 + 14 * (1 - sizeK)) * (0.7 + 0.6 * Math.random()),
          amp: amp * (0.6 + 0.4 * Math.random()),
          attack,
          tail: tail * (0.7 + 0.6 * Math.random()),
          flight,
          pan: Math.max(-0.95, Math.min(0.95, pc.x * 0.9 + (Math.random() - 0.5) * 0.15)),
          mode,
        });
      }
    }
  }

  // un grano de ruido afinado; su envolvente, su tono y su paneo siguen al polvo
  _grain({ at, f, Q, amp, attack, tail, flight, pan, mode }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true; // los granos de la implosión pueden durar más que el ruido guardado
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const env = ctx.createGain();
    const panner = ctx.createStereoPanner();
    const a = amp * Math.sqrt(Q) / 2.5; // una banda angosta deja pasar menos ruido
    const side = Math.sign(pan) || (Math.random() < 0.5 ? -1 : 1);
    const G = env.gain, F = filter.frequency, P = panner.pan;
    G.setValueAtTime(0, at);
    P.setValueAtTime(pan, at);
    let end;
    if (mode === 'implosion') {
      // al revés: crece hacia el centro, sube de tono y se corta al llegar
      const dur = Math.min(6, Math.max(0.3, flight * 0.9)) * (0.7 + 0.3 * Math.random());
      filter.Q.value = Q;
      F.setValueAtTime(f * 0.5, at);
      F.exponentialRampToValueAtTime(f * 1.6, at + dur);
      G.setValueAtTime(0.0001, at);
      G.exponentialRampToValueAtTime(a * 0.7, at + dur);
      G.linearRampToValueAtTime(0, at + dur + 0.015);
      P.linearRampToValueAtTime(0, at + dur);
      end = at + dur + 0.03;
    } else if (mode === 'explosion') {
      // sale de golpe: chasquido, cae de tono y vuela hacia su lado
      const at2 = Math.min(attack, 0.006);
      filter.Q.value = Q * 0.6;
      F.setValueAtTime(f * 1.8, at);
      F.exponentialRampToValueAtTime(f * 0.45, at + at2 + tail * 0.8);
      G.linearRampToValueAtTime(a * 0.8, at + at2);
      G.setTargetAtTime(0, at + at2, tail * 0.22);
      P.linearRampToValueAtTime(Math.max(-1, Math.min(1, pan + side * 0.9)), at + at2 + tail * 0.4);
      end = at + at2 + tail * 1.2;
    } else {
      // deriva: aparece, se aleja hacia su lado y baja un poco de tono
      filter.Q.value = Q;
      F.setValueAtTime(f, at);
      F.exponentialRampToValueAtTime(f * 0.85, at + attack + tail);
      G.linearRampToValueAtTime(a, at + attack);
      G.setTargetAtTime(0, at + attack, tail / 3);
      P.linearRampToValueAtTime(Math.max(-1, Math.min(1, pan + side * 0.6)), at + attack + tail * 1.2);
      end = at + attack + tail * 1.5;
    }
    src.connect(filter).connect(env).connect(panner).connect(this.grainBus);
    src.start(at, Math.random() * 3);
    src.stop(end);
  }

  // Coral: ramas que se sueltan en este cuadro ({ count (partículas), x (pantalla) }).
  // Cada una se quiebra en el momento en que se suelta (cuando empieza a volverse polvo).
  // Las ramitas de la punta (la rama adelgaza) suenan tenues: un tic afinado a su cara;
  // una rama que desaparece, el quiebre entero. Entre medio, el nivel sube con el tamaño.
  branches(list) {
    if (!this.ready || !this.enabled) return;
    const now = this.ctx.currentTime;
    this._snapBudget = Math.min(8, this._snapBudget + (this._snapT === undefined ? 8 : (now - this._snapT) * 10));
    this._snapT = now;
    // de más grande a más chica: si hay muchas a la vez, suenan las que más se ven
    const sorted = [...list].sort((a, b) => b.count - a.count);
    let snaps = 0;
    for (let i = 0; i < sorted.length && i < 6; i++) {
      const br = sorted[i];
      const at = now + 0.005 + i * 0.02 + Math.random() * 0.01;
      const pan = Math.max(-0.9, Math.min(0.9, br.x * 0.9));
      // 0 ramita (unas 20 partículas o menos) … 1 rama entera (unas 160 o más)
      const big = smooth01(4.3, 7.3, Math.log2(1 + br.count));
      if (big < 0.25 || snaps >= 3 || this._snapBudget < 1) {
        this._tick({ at, face: br.face ?? 0, pan, k: Math.max(0.3, big * 4) });
      } else {
        this._snapBudget -= 1;
        snaps++;
        this._snap({ at, size: big, pan, level: 0.15 + 0.85 * big });
      }
    }
  }

  // Una ramita que cae: un tic tenue, afinado a la nota de su cara (k 0..1: cuánto).
  _tick({ at, face, pan, k }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = ctx.createBiquadFilter();
    fl.type = 'bandpass';
    const ratio = GRAIN_RATIOS[(Math.random() * GRAIN_RATIOS.length) | 0];
    fl.frequency.value = Math.min(7000, this._bandFreq(face) * ratio * 4);
    fl.Q.value = 8;
    const G = ctx.createGain();
    const P = ctx.createStereoPanner();
    P.pan.value = pan;
    G.gain.setValueAtTime(0, at);
    G.gain.linearRampToValueAtTime(SNAP_LEVEL * 0.12 * k * Math.sqrt(8) / 1.5, at + 0.002);
    G.gain.setTargetAtTime(0, at + 0.003, 0.012 + Math.random() * 0.012);
    src.connect(fl).connect(G).connect(P).connect(this.snapBus);
    src.onended = () => P.disconnect();
    src.start(at, Math.random() * 3.5, 0.15);
  }

  // Una rama que se quiebra: seca y explosiva. Un estallido de ruido ancho que ataca de
  // golpe, un cuerpo corto y apagado (más grave cuanto más gruesa la rama) y astillas
  // apretadas justo detrás. Todo dura unos 50 ms; la cola la pone la reverb.
  _snap({ at, size, pan, level = 1 }) {
    const ctx = this.ctx;
    const out = ctx.createStereoPanner();
    out.pan.value = pan;
    out.connect(this.snapBus);
    const amp = SNAP_LEVEL * level;
    let last = null;
    let lastEnd = 0;
    const hit = (t, a, type, f, Q, decay) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = Q;
      const G = ctx.createGain();
      const peak = type === 'bandpass' ? (a * Math.sqrt(Q)) / 1.5 : a;
      G.gain.setValueAtTime(0, t);
      G.gain.linearRampToValueAtTime(peak, t + 0.0004); // ataque instantáneo
      G.gain.setTargetAtTime(0, t + 0.0005, decay);
      src.connect(fl).connect(G).connect(out);
      const len = decay * 7 + 0.01;
      src.start(t, Math.random() * 3.5, len);
      if (t + len > lastEnd) {
        lastEnd = t + len;
        last = src;
      }
    };
    // el estallido: ruido ancho
    hit(at, amp, 'highpass', 600 + 500 * (1 - size), 0.7, 0.005 + 0.004 * size);
    // el cuerpo: corto, sin resonar
    const body = (720 - 400 * size) * (0.9 + Math.random() * 0.2);
    hit(at, amp * 0.8, 'bandpass', body, 2.5, 0.01 + 0.012 * size);
    hit(at + 0.001, amp * 0.45, 'bandpass', body * 2.4, 3, 0.007 + 0.006 * size);
    // astillas, apretadas detrás del estallido
    const splinters = 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < splinters; k++) {
      const t = at + 0.005 + Math.random() * 0.04;
      hit(t, amp * (0.35 - k * 0.05), 'bandpass', 2000 + Math.random() * 3500, 2.5, 0.0015 + Math.random() * 0.002);
    }
    if (last) last.onended = () => out.disconnect();
  }

  // Cristal: los trozos que se quiebran revientan como explosiones a lo lejos, a mitad de
  // lo que tardan en irse (breakMs). Las explosiones se reponen (unas 3 por segundo): si no
  // alcanzan, o el trozo es un grano suelto, un estallido chico.
  _shatter(pieces, breakMs) {
    const now = this.ctx.currentTime;
    const sizeK = this.death.size / 100;
    const chunkK = this.death.chunk / 100;
    const win = Math.max(0.03, breakMs / 1000);
    const refill = this._boomT === undefined ? 4 : (now - this._boomT) * 3;
    this._boomBudget = Math.min(4, this._boomBudget + refill);
    this._boomT = now;
    const list = pieces
      .map((pc) => ({ pc, big: Math.min(1, Math.log2(1 + pc.n) / 4 + chunkK * 0.3) }))
      .sort((p, q) => q.big - p.big);
    const booms = Math.min(3, Math.floor(this._boomBudget), list.filter((e) => e.pc.n >= 2).length);
    list.forEach(({ pc, big }, i) => {
      const at = now + win * 0.5 + Math.random() * 0.01;
      const hz = fold(this._bandFreq(pc.face), 50) * 2 ** ((1 - sizeK) * 0.6);
      const pan = Math.max(-0.9, Math.min(0.9, pc.x * 0.9));
      if (i < booms) {
        this._boomBudget -= 1;
        this._boom({ at, big, hz, pan, amp: BOOM_LEVEL * (0.3 + 0.7 * big) / Math.sqrt(booms) });
      } else if (this._grainBudget >= 1) {
        this._grainBudget -= 1;
        this._pop({ at, hz, pan, k: 0.4 + 0.6 * big });
      }
    });
  }

  // un golpe de ruido por un filtro fijo (type, f, Q) con su envolvente (attack, decay).
  // Devuelve la fuente y cuándo termina
  _noiseHit(dest, t, { a, type, f, Q = 0.7, attack, decay }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.Q.value = Q;
    fl.frequency.value = f;
    const G = ctx.createGain();
    const peak = type === 'bandpass' ? (a * Math.sqrt(Q)) / 1.2 : a;
    G.gain.setValueAtTime(0, t);
    G.gain.linearRampToValueAtTime(peak, t + attack);
    G.gain.setTargetAtTime(0, t + attack, decay);
    src.connect(fl).connect(G).connect(dest);
    const len = attack + decay * 6 + 0.01;
    src.start(t, Math.random() * 3.5, len);
    return { src, end: t + len };
  }

  // Explosión a lo lejos, sólo ruido, afinada a la cara (hz: su nota en 50–100 Hz).
  // Cada una con su tipo, su distancia y su intensidad: nunca dos iguales.
  // big (0..1): el tamaño del trozo · type: para pedir un tipo; sin él, se sortea
  _boom({ at, big, hz, pan, amp, type }) {
    const ctx = this.ctx;
    const R = Math.random;
    const nodes = [];
    let last = null;
    const keep = (h) => {
      if (!last || h.end > last.end) last = h;
    };
    // el tipo: los trozos grandes, más dramáticos; no dos seguidas iguales
    if (!type) {
      const kinds = big < 0.45
        ? [['distant', 3], ['thump', 3], ['thunder', 1], ['chain', 1]]
        : [['distant', 1], ['thump', 2], ['thunder', 3], ['collapse', 3], ['chain', 2]];
      for (let tries = 0; tries < 3 && (!type || type === this._lastBoom); tries++) {
        let x = R() * kinds.reduce((t, [, w]) => t + w, 0);
        type = kinds.find(([, w]) => (x -= w) < 0)[0];
      }
    }
    this._lastBoom = type;
    // la distancia: lejos, más oscura, más blanda y más mojada
    const far = R();
    const dark = 1 - 0.5 * far;
    const soft = 1 + 1.5 * far;
    // la intensidad: varía mucho; a veces, una enorme (más fuerte y más larga)
    const huge = R() < 0.15 + 0.15 * big;
    const a = amp * 2 ** ((R() - 0.5) * 1.6) * (huge ? 1.7 : 1) * (1.15 - 0.3 * far);
    const L = (0.7 + 0.7 * big) * (huge ? 1.6 : 1);
    const place = (p) => {
      const sp = ctx.createStereoPanner();
      sp.pan.value = Math.max(-1, Math.min(1, p));
      sp.connect(this.boomBus);
      const w = ctx.createGain();
      w.gain.value = 0.15 + 0.9 * far;
      sp.connect(w).connect(this.wet);
      nodes.push(sp, w);
      return sp;
    };
    const out = place(pan);
    const wide = () => place(pan * 0.4 + (R() - 0.5) * 1.6);
    // las piezas (un ruido muy grave deja pasar poco: se compensa, para que el golpe pese)
    const lp = (dest, t, lv, f, attack, decay, Q = 0.9) => {
      const a = lv * Math.min(3, Math.sqrt(500 / f));
      keep(this._noiseHit(dest, t, { a, type: 'lowpass', f, Q, attack, decay }));
    };
    // el chasquido de cerca
    const crack = (t, lv) => lp(out, t, lv, 2300 * dark, 0.001 * soft, 0.008 + 0.01 * big, 0.7);
    // el golpe, en la nota de la cara
    const core = (t, lv, dest = out) =>
      lp(dest, t, lv, hz * 2.6 * dark, 0.006 * soft + 0.006 * big, (0.12 + 0.3 * big) * L, 1.1);
    // el peso, bajo la nota
    const sub = (t, lv) => lp(out, t, lv, hz * 0.9, 0.02 * soft, (0.3 + 0.5 * big) * L, 1.3);
    // el retumbe que queda
    const rumble = (t, lv, len = 1) =>
      lp(out, t, lv, (350 + 400 * big) * dark, 0.03 * soft, (0.22 + 0.5 * big) * L * len, 0.7);
    // escombros: n golpecitos repartidos en span (fade: cada vez menos y más bajos)
    const debris = (t0, n, span, lv, fade = 0) => {
      for (let k = 0; k < n; k++) {
        const u = R() ** (1 + fade);
        keep(this._noiseHit(out, t0 + u * span, {
          a: lv * (1 - fade * 0.7 * u) * (0.5 + R() * 0.5),
          type: 'bandpass',
          f: (400 + R() * 1200) * dark,
          Q: 1.5,
          attack: 0.001,
          decay: 0.003 + R() * 0.009,
        }));
      }
    };
    // ecos: el golpe que vuelve desde otros lados, cada vez más bajo y más oscuro
    const echoes = (t0, n, gap, lv) => {
      let t = t0;
      for (let k = 0; k < n; k++) {
        t += gap * (0.6 + R() * 0.8);
        const f = (hz * 4 + 250) * dark * 0.85 ** k;
        lp(wide(), t, lv * 0.65 ** k, f, 0.02 * soft + 0.01 * k, (0.12 + 0.25 * big) * L, 0.9);
      }
    };
    switch (type) {
      case 'thump': // un cañonazo hondo; sus ecos, lejos y separados, como en un cañón
        sub(at, a);
        core(at, a * 0.7);
        rumble(at + 0.01, a * 0.3);
        echoes(at, 1 + Math.round(R() + big), 0.25 + 0.3 * R(), a * 0.4);
        debris(at + 0.01, 2 + Math.round(2 * big), 0.15, a * 0.15);
        break;
      case 'thunder': { // estalla y rueda: retumbos irregulares que crecen y se van
        if (far < 0.6) crack(at, a * 0.5);
        core(at, a * 0.8);
        sub(at, a * 0.5);
        const n = 6 + Math.round(10 * big * (huge ? 1.5 : 1));
        const span = (0.7 + 1.6 * big) * L;
        let t = 0;
        for (let k = 0; k < n; k++) {
          t += (span / n) * (0.3 + R() * 1.4);
          const x = Math.min(1, t / span);
          const swell = Math.sin(Math.PI * Math.min(1, x ** 0.6)) * 0.8 + 0.2;
          const lv = a * 0.45 * swell * (0.6 + R() * 0.4);
          lp(wide(), at + 0.03 + t, lv, (150 + R() * 350) * dark, 0.03 + 0.05 * R(), 0.08 + 0.2 * R(), 0.8);
        }
        break;
      }
      case 'collapse': // estalla y caen los escombros, cada vez menos
        if (far < 0.5) crack(at, a * 0.4);
        core(at, a * 0.8);
        rumble(at + 0.01, a * 0.45, 1.6);
        debris(at + 0.01, 15 + Math.round(25 * big * (huge ? 1.4 : 1)), (0.5 + 1.1 * big) * L, a * 0.4, 1.5);
        break;
      case 'chain': { // varias encadenadas, cada una a su fuerza; la última, la más grande
        const n = 2 + Math.round(R() * (1 + 1.5 * big));
        let t = at;
        let p = pan;
        for (let k = 0; k < n; k++) {
          const lv = k === n - 1 ? 1 : 0.35 + 0.5 * R();
          p = Math.max(-0.9, Math.min(0.9, p + (R() - 0.5) * 0.6));
          const dest = place(p);
          core(t, a * lv, dest);
          debris(t + 0.005, 2 + Math.round(3 * lv), 0.12, a * 0.2 * lv);
          if (k === n - 1) {
            sub(t, a * 0.6);
            rumble(t + 0.01, a * 0.4);
          }
          t += 0.08 + R() * 0.3;
        }
        break;
      }
      default: // lejana: golpe, retumbe, ecos que rebotan y escombros apagados
        if (far < 0.4) crack(at, a * 0.35);
        core(at, a);
        rumble(at + 0.004, a * 0.55);
        echoes(at, 1 + Math.round(3 * big), 0.07 + 0.15 * big, a * 0.5);
        debris(at + 0.01, 3 + Math.round(6 * big), 0.12 + 0.3 * big, a * 0.22);
    }
    if (last) last.src.onended = () => setTimeout(() => nodes.forEach((n) => n.disconnect()), 300);
  }

  // un estallido chico y lejano (granos sueltos, o cuando no alcanzan las explosiones)
  _pop({ at, hz, pan, k }) {
    const out = this.ctx.createStereoPanner();
    out.pan.value = pan;
    out.connect(this.boomBus);
    const h = this._noiseHit(out, at, {
      a: BOOM_LEVEL * 0.9 * k * 2 ** ((Math.random() - 0.5) * 1.4),
      type: 'lowpass',
      f: (hz * 6 + 200) * (0.6 + 0.8 * Math.random()),
      Q: 0.9,
      attack: 0.003 + 0.008 * Math.random(),
      decay: (0.05 + 0.05 * k) * (0.6 + 0.9 * Math.random()),
    });
    h.src.onended = () => setTimeout(() => out.disconnect(), 300);
  }

  // borrar todo: el filtro se cierra un instante y vuelve
  clear() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.lp.frequency.cancelScheduledValues(t);
    this.lp.frequency.setTargetAtTime(220, t, 0.08);
    this.lp.frequency.setTargetAtTime(9000, t + 0.45, 0.4);
  }

  // ───────────────────────────── cada cuadro

  // faces: estados de las caras · speeds: velocidad efectiva de cada eje (rad/s)
  // mass: cuánta forma hay (granos vivos y lo que queda de los que se desprenden)
  // branches: ramas vivas del coral
  // particles: { energy (partículas visibles × opacidad), x (pantalla) }
  update(faces, dt, opts = {}) {
    const { speeds = [0, 0, 0], mass = 0, branches = 0, particles = { energy: 0, x: 0 } } = opts;
    this._grainBudget = Math.min(24, this._grainBudget + dt * 60);
    if (!this.ready) return;
    const life = this.life;
    const tau = Math.min(1.2, Math.max(0.06, (life / 1000) * 0.02)); // envolvente: más vida, más lenta
    const sat = this.form.look.sat;
    const Q = 1.5 + sat * 26;
    const qComp = Math.sqrt(Q) / 2.2; // una banda más angosta deja pasar menos ruido

    // envolventes: lo que aparece suena enseguida (rise); lo que se va, se funde (fall)
    const env = (param, target, fall, rise = 0.04) =>
      this._glide(param, target, target > (this._last.get(param) ?? -Infinity) ? rise : fall);

    // caras
    faces.forEach((f, i) => {
      const facing = Math.max(0, f.facing);
      const ink = f.ink > 0.0005 ? Math.pow(f.ink * 8, 0.6) : 0;
      // la cara que se dibuja se acentúa con la violencia del trazo (y sube enseguida)
      const accent = f.activity * (0.4 + 0.9 * this.strokeV);
      const lvl = Math.min(1.2, ink * (0.3 + 0.7 * facing) * 0.55 + accent);
      this.faceLevels[i] = Math.min(1, lvl);
      const b = this.bands[i];
      env(b.gain.gain, lvl * qComp * 0.5, tau, 0.06); // la tinta suena al aparecer; se va con la vida
      this._glide(b.filter.Q, Q, 0.2);
      if (f.role !== this._faceRole[i]) {
        this._faceRole[i] = f.role;
        this._updateNotes();
      }
      this._glide(b.filter.frequency, this._bandFreq(i), 0.25);
    });

    // trazo: la velocidad lo es todo. Sube de golpe y satura; con el puntero quieto se
    // apaga enseguida. Quieto es un rato sin puntos nuevos; con cuadros lentos, el rato
    // es más largo
    const s = this._stroke;
    const nowT = this.ctx.currentTime;
    const frameGap = nowT - (this._updT ?? nowT);
    this._updT = nowT;
    if (s.active && nowT - s.t > Math.max(0.07, frameGap * 2.5)) s.speed *= Math.exp(-dt / 0.05);
    const sp = s.active ? clamp01(s.speed / 1.2) : 0;
    const v = sp ** 1.4;
    // la voz de la cara; hacia una arista el filtro se abre y resuena, y se funde (a
    // potencia constante) con la voz de la cara vecina: en la arista misma, mitad y mitad
    const edge = s.edge;
    const mixN = s.neighbor >= 0 ? 0.5 * smooth01(0.55, 1, edge) : 0;
    const crystal = this.form.style === 'crystal';
    // la velocidad sube el tono de la voz, salvo en cristal (ahí suena a motor)
    const shift = 2 ** ((crystal ? 0 : sp * 3.3) + edge - 0.25);
    const qMul = (1.3 - 0.8 * sp) * (1 + 4 * edge * edge) / (1 + s.width / 28);
    const half = this.ctx.sampleRate / 2;
    FACE_VOICE.forEach((fv, i) => {
      const bv = this.brushVoices[i];
      let w = 0;
      if (i === s.face) w = Math.cos((mixN * Math.PI) / 2);
      else if (i === s.neighbor) w = Math.sin((mixN * Math.PI) / 2);
      const f = Math.min(fv.max, this._bandFreq(i) * fv.mul * shift);
      const Q = fv.type === 'bandpass' ? fv.q * qMul : Math.min(18, fv.q * qMul);
      this._glide(bv.filter.frequency, f, 0.02);
      this._glide(bv.filter.Q, Q, 0.04);
      // mismo nivel que una banda de f/1.5 de ancho, sea cual sea el filtro
      let bw = f / Math.max(0.3, Q);
      if (fv.type === 'lowpass') bw = f;
      else if (fv.type === 'highpass') bw = Math.max(500, half - f);
      this._glide(bv.gain.gain, w * Math.min(4, Math.sqrt(f / 1.5 / bw)) * fv.trim, 0.03);
    });
    const brushTarget = s.active ? (0.03 + 1.2 * v) * (0.7 + 0.6 * s.pressure) : 0;
    this._glide(this.brush.gain.gain, brushTarget, brushTarget > this._lastBrush ? 0.006 : s.active ? 0.05 : 0.1);
    this._lastBrush = brushTarget;
    this._glide(this.brushDrive.gain, 1 + 22 * v, 0.02);
    this._glide(this.brush.pan.pan, (s.u - 0.5) * 1.4, 0.03);
    this.strokeV = v; // también la lee la imagen: es el sacudón de la forma
    // violencia: sigue a la saturación del trazo al instante; se sostiene medio segundo
    // y después cae suave
    const viol = s.active && this.enabled ? v : 0;
    if (viol >= this.violence) {
      this.violence = viol;
      this._violHold = nowT + 0.5;
    } else if (nowT > this._violHold) {
      this.violence += (viol - this.violence) * (1 - Math.exp(-Math.min(0.25, Math.max(0, frameGap)) / 0.3));
    }

    // masa: el fondo aparece con la forma y se va con ella
    const p = mass > 0.05 ? 1 - Math.exp(-mass / 30) : 0;
    this.presence = p;
    // entra con la forma y se va fundiéndose
    this._glide(this.bed.gain, p, p > this._lastBed ? 0.12 : 0.8);
    this._lastBed = p;

    // partículas: la nube suena mientras se ven, con su paneo
    const pe = particles.energy;
    const cloudK = pe > 1 ? Math.min(1, pe / 900) ** 0.7 : 0;
    const sizeK = this.death.size / 100;
    const cloudF = 450 * 2 ** ((1 - sizeK) * 2.6) * (this.death.mode === 'explosion' ? 1.3 : 1);
    env(this.cloud.gain.gain, cloudK * 0.07 * (1 - 0.6 * p), 0.12);
    // con forma a la vista, todo el polvo se aparta: que se oiga el fondo de su estilo
    this._glide(this.grainOut.gain, 1 - 0.45 * p, 0.3);
    this._glide(this.cloud.filter.frequency, cloudF, 0.3);
    this._glide(this.cloud.pan.pan, particles.x * 0.85, 0.15);

    // compuerta: hay sonido solo si hay forma o partículas; entra y sale con fundidos
    const open = Math.max(mass > 0.05 ? 1 - Math.exp(-mass / 6) : 0, pe > 1 ? 1 - Math.exp(-pe / 120) : 0);
    this._glide(this.gate.gain, open, open > this._lastGate ? 0.08 : 0.6);
    this._lastGate = open;

    // el trazo y el fondo: con forma a la vista, el ruido del trazo se mete en el fondo en
    // vez de taparlo (queda a la altura del fondo excitado, no encima)
    this._glide(this.brushDirect.gain, 1 / (1 + 10 * p), 0.2);
    this._glide(this.brushToStyle.gain, 0.08 * p, 0.2);
    // el trazo excita el fondo, que sube con él al instante y vuelve despacio: el viento
    // se hincha y se aclara, el retumbe crece y la saturación aprieta. En cristal, menos:
    // el peine aclarado y saturado ruge como un motor, y ahí lo que se hincha es el coro
    env(this.washGain.gain, 0.16 * (1 + 1.6 * v), 0.35);
    env(this.wash.frequency, 700 * 2 ** ((crystal ? 0.7 : 2) * v), 0.4);
    env(this.rumbleGain.gain, Math.min(1, mass / 260) * 0.5 * (1 + 0.8 * v), 0.6);
    env(this.driveIn.gain, 1 + (crystal ? 1.2 : 2.5) * v, 0.4);

    // estilo: su carácter sigue a su geometría, y el trazo lo empuja.
    // orgánico: el filtro se abre con la forma y con el trazo
    env(this.organicLp.frequency, Math.min(12000, (900 + 2400 * p) * 2 ** (2.3 * v)), 0.5);
    // coral: más ramas, más crepitar; el trazo lo acelera y lo espesa
    const crackleRate = 0.35 + 1.4 * Math.min(1, branches / 1500);
    env(this.crackle.playbackRate, crackleRate * (1 + 2.5 * v), 0.5);
    env(this.crackleDepth.gain, 2.4 * (1 + 1.2 * v), 0.5);
    // cristal: el peine resuena más con la forma y se queda en la nota del fondo (si
    // siguiera al trazo, revolucionaría como un motor)
    env(this.combFb.gain, Math.min(0.94, 0.55 + 0.33 * p), 0.5);
    this._glide(this.comb.delayTime, 1 / (this.f0 * 4), 0.4);
    // cristal, el coro: trazando, el acorde de su cara; tras un rato quieto, el de la nota
    // del fondo. Un juego se funde en el otro. Se hincha con la violencia al instante y
    // se apaga lento
    if (s.active) this._choirLastT = nowT;
    const choirCur = this.choirBanks[this.choirBank];
    const choirWant = s.active ? s.face : nowT - this._choirLastT > 2.5 ? -1 : choirCur.face;
    if (choirCur.face !== choirWant) {
      const other = this.choirBanks[1 - this.choirBank];
      if (nowT - other.offT > 0.5) {
        this._choirTune(other, choirWant);
        other.out.gain.setTargetAtTime(1, nowT, 0.04);
        choirCur.out.gain.setTargetAtTime(0, nowT, 0.15);
        choirCur.offT = nowT;
        this.choirBank = 1 - this.choirBank;
      }
    }
    env(this.choir.gain, crystal ? p * (0.15 + (s.active ? 0.4 + 1.8 * v : 0)) : 0, 1.6, 0.04);

    // efectos afinados a la forma: la nota de la cara que se dibuja (o la última)
    if (s.active) this._fxFace = s.face;
    const fxNote = fold3(this._fxFace >= 0 ? this._bandFreq(this._fxFace) : this.f0 * 2, 110);
    if (fxNote !== this._fxNote) {
      this._fxNote = fxNote;
      this._tuneFx();
    }

    // LFO del giro: la velocidad de cada eje es la frecuencia; quieto, sin modulación
    const [sx, sy, sz] = speeds;
    const lfoSet = (osc, depth, speed, maxRate, maxDepth) => {
      const k = Math.abs(speed) / MAX_ROT;
      this._glide(osc.frequency, Math.max(0.005, k * maxRate), 0.3);
      this._glide(depth.gain, Math.sign(speed || 1) * Math.min(1, k * 8) * maxDepth, 0.4);
    };
    lfoSet(this.lfoX, this.lfoXDepth, sx, 2.2, 1500);  // centésimas: ±1.25 octavas
    lfoSet(this.lfoY, this.lfoYDepth, sy, 1.6, 0.75);  // paneo
    lfoSet(this.lfoZ, this.lfoZDepth, sz, 5, 28);      // vibrato

    // Leslie: los rotores aceleran y frenan con inercia
    this._rotorStep(this.horn, dt, 0.7);
    this._rotorStep(this.drum, dt, 2.2);

    // nivel de salida (la forma respira con el sonido)
    this.analyser.getFloatTimeDomainData(this._buf);
    let sum = 0;
    for (let i = 0; i < this._buf.length; i++) sum += this._buf[i] * this._buf[i];
    const rms = Math.sqrt(sum / this._buf.length);
    const lvlT = Math.min(1, rms * 3.5);
    // sube con el golpe, cae suave
    this.level += (lvlT - this.level) * Math.min(1, dt * (lvlT > this.level ? 30 : 8));
  }

  // ───────────────────────────── interno

  // lleva un parámetro a un valor con suavizado; si ya va hacia ahí, no hace nada
  _glide(param, value, tau) {
    const last = this._last.get(param);
    if (last !== undefined && Math.abs(last - value) < 1e-4 * (1 + Math.abs(value))) return;
    this._last.set(param, value);
    param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  // ── notas

  // la nota de una cara: la base por su armónico y por su papel (arriba, abajo)
  _bandFreq(i) {
    return this.f0 * FACE_HARM[i] * (ROLE_MUL[this._faceRole[i]] || 1);
  }

  // tono → nota base (pentatónica, dos octavas desde La 55 Hz) y nombres de las caras
  _updateNotes() {
    const hue = ((this.form.look.hue % 360) + 360) % 360;
    const idx = Math.min(9, Math.floor(hue / 36));
    const semis = PENTA[idx % 5] + 12 * Math.floor(idx / 5);
    this.f0 = 55 * 2 ** (semis / 12);
    this.faceNotes = FACE_HARM.map((_, i) => noteName(this._bandFreq(i)));
  }

  // ── controles → nodos

  _applyAll() {
    this._applyForm();
    this._applyBrush();
    this._applyLights();
    this._applyDeath();
  }

  // remolino: vibrato (retardo modulado) y giro en el estéreo de todo el polvo
  _applyDeath() {
    const s = this.death.swirl / 100;
    this._glide(this.swirlVib.frequency, 1.5 + s * 6.5, 0.2);
    this._glide(this.swirlVibDepth.gain, s * 0.0016, 0.2);
    this._glide(this.swirlSpin.frequency, 0.15 + s * 1.2, 0.2);
    this._glide(this.swirlSpinDepth.gain, s * 0.85, 0.2);
  }

  _applyForm() {
    const { style, detail, look } = this.form;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // estilo: fundido entre los tres caminos
    this._glide(this.gOrganic.gain, style === 'organic' ? 1 : 0, 0.2);
    this._glide(this.gCrystal.gain, style === 'crystal' ? 1.6 : 0, 0.2);
    this._glide(this.gCoral.gain, style === 'coral' ? 1.3 : 0, 0.2); // el crepitar mide poco: es todo picos
    // tono: la nota base del oscilador (el peine del cristal la sigue en update)
    for (const o of this.oscs) this._glide(o.frequency, this.f0, 0.15);
    this._glide(this.sub.frequency, this.f0 / 2, 0.15);
    // detalle: al máximo, limpio; al bajar, oscilador + bitcrusher
    const k = (7 - detail) / 7; // 0 limpio … 1 lo más crudo
    this._glide(this.oscGain.gain, k > 0 ? 0.025 + k * 0.05 : 0, 0.2);
    for (const c of [this.crusher, this.brushCrush]) {
      if (!c) continue;
      const p = c.parameters;
      p.get('bits').setTargetAtTime(k > 0 ? 14 - k * 11 : 16, t, 0.05);
      p.get('down').setTargetAtTime(1 + Math.pow(k, 1.6) * 28, t, 0.05);
      p.get('mix').setTargetAtTime(k > 0 ? 0.45 + k * 0.55 : 0, t, 0.08);
    }
    // saturación: drive
    if (this._lastSat === undefined || Math.abs(this._lastSat - look.sat) > 0.02) {
      this._lastSat = look.sat;
      // tanh con pre-ganancia; la compensación deja subir el nivel solo un poco
      const G = 1 + look.sat * 14;
      const bias = look.sat * 0.15; // algo de asimetría: armónicos pares
      const makeup = 1 / Math.pow(G, 0.85);
      const curve = new Float32Array(2048);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = (Math.tanh(G * x + bias) - Math.tanh(bias)) * makeup;
      }
      this.drive.curve = curve;
    }
    // opacidad: cuanto más transparente, más reverb
    const wet = 0.18 + (1 - look.opacity) * 0.8;
    this._glide(this.wet.gain, wet, 0.15);
    this._glide(this.dry.gain, 1 - wet * 0.45, 0.15);
  }

  _applyBrush() {
    // trazo fino: paso alto alto (sonido delgado); grueso: con cuerpo
    const k = clamp01((this.brushPx - 4) / 36);
    this._glide(this.hp.frequency, 650 * Math.pow(30 / 650, k), 0.15);
  }

  _applyLights() {
    const L = this.lights;
    if (!L) return;
    const apply = (rotor, st, isHorn) => {
      // órbita: velocidad del rotor (Leslie lento ~0.8 Hz, rápido ~7 Hz)
      const o = st.orbit ?? 0;
      rotor.target = (isHorn ? 6.8 : 5.8) * Math.pow(Math.abs(o) / 100, 1.2) * Math.sign(o || 1);
      // posición: paneo (horizontal) y brillo (vertical)
      const az = (st.az * Math.PI) / 180;
      this._glide(rotor.pan.pan, Math.sin(az) * 0.85, 0.08);
      this._glide(rotor.shelf.gain, (st.el / 90) * 9, 0.1);
      // color: formante; saturación del color, cuánto se marca
      const f = 220 * 2 ** ((st.hue / 360) * 4.4) * (isHorn ? 1 : 0.35);
      this._glide(rotor.tone.frequency, f, 0.1);
      this._glide(rotor.tone.gain, st.sat * 10, 0.1);
      // intensidad: nivel (una luz apagada no silencia: apaga)
      const front = 0.8 + 0.2 * Math.cos(az);
      this._glide(rotor.level.gain, (0.25 + 0.85 * (st.intensity / 100)) * front, 0.1);
    };
    apply(this.horn, L[0], true);
    apply(this.drum, L[1], false);
  }

  // un rotor del Leslie se acerca a su velocidad con inercia; casi quieto, no modula
  _rotorStep(rotor, dt, inertia) {
    const target = rotor.target ?? 0;
    rotor.rate += (target - rotor.rate) * Math.min(1, dt / inertia);
    const r = Math.abs(rotor.rate);
    this._glide(rotor.osc.frequency, r, 0.05);
    const k = Math.min(1, r / 0.6) * Math.sign(rotor.rate || 1);
    this._glide(rotor.amL.gain, rotor.amDepth * k, 0.1);
    this._glide(rotor.amR.gain, -rotor.amDepth * k, 0.1);
    this._glide(rotor.dop.gain, rotor.dopDepth * Math.abs(k), 0.1);
  }

  // Respuesta de una sala: ruido que cae 60 dB en `seconds` y se oscurece con el tiempo.
  // length: largo total (s) · pre: silencio inicial (s) · el filtro de la cola parte en
  // `open` (0..1, cuán brillante), se cierra en `fade` segundos y no baja de `floor`
  _impulse(seconds, { length, pre, open, fade, floor }) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * length);
    const start = Math.floor(sr * pre);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = start; i < len; i++) {
        const t = (i - start) / sr;
        lp += (open * Math.exp(-t / fade) + floor) * (Math.random() * 2 - 1 - lp);
        d[i] = lp * Math.exp((-6.9 * t) / seconds);
      }
    }
    return buf;
  }

  // reverb: la cola dura según la vida (de ~1.2 s a ~11 s); cambia con un fundido
  _setVerb(first = false) {
    const ctx = this.ctx;
    const k = Math.log(this.life / 1000) / Math.log(300);
    const seconds = 1.2 + 9.8 * clamp01(k);
    if (this._verbSeconds && Math.abs(this._verbSeconds - seconds) < 0.15) return;
    this._verbSeconds = seconds;
    const buf = this._impulse(seconds, {
      length: Math.min(12, seconds * 1.1), pre: 0.02, open: 0.6, fade: seconds * 0.5, floor: 0.04,
    });
    const next = first ? 0 : 1 - this.verbActive;
    const now = ctx.currentTime;
    this.verbs[next].conv.buffer = buf;
    this.verbs[next].gain.gain.setTargetAtTime(1, now, first ? 0.01 : 0.3);
    if (!first) this.verbs[this.verbActive].gain.gain.setTargetAtTime(0, now, 0.3);
    this.verbActive = next;
  }

  // afina un juego del coro al acorde de una cara (sin cara, a la nota del fondo)
  _choirTune(bank, face) {
    const root = face >= 0 ? fold(this._bandFreq(face), CHOIR_REG[face]) : fold(this.f0 * 2, 98);
    const t = this.ctx.currentTime;
    for (const v of bank.voices) {
      const f = Math.min(8000, root * v.ratio);
      v.filter.frequency.setValueAtTime(f, t);
      v.gain.gain.setValueAtTime(v.lvl * Math.sqrt(v.q / f) * CHOIR_K, t);
    }
    bank.face = face;
  }

  // ── efectos

  // la cadena de efectos: metal → anillo → delay → reverb → eq. Devuelve su salida
  _buildFx(ctx, input, g, bq) {
    const fx = (this.fx = {});
    // metal: inserto con mezcla (seco/mojado a potencia constante)
    const metalOut = g(1);
    fx.metalDry = g(1);
    fx.metalWet = g(0);
    input.connect(fx.metalDry).connect(metalOut);
    if (this.metalNode) input.connect(this.metalNode).connect(fx.metalWet).connect(metalOut);
    // anillo: la señal por una portadora (una ganancia que oscila entre -1 y 1)
    const ringOut = g(1);
    fx.ringDry = g(1);
    fx.ringWet = g(0);
    fx.ringVca = g(0);
    fx.ringOsc = ctx.createOscillator();
    fx.ringOsc.frequency.value = 220;
    fx.ringOsc.connect(fx.ringVca.gain);
    fx.ringOsc.start();
    metalOut.connect(fx.ringDry).connect(ringOut);
    metalOut.connect(fx.ringVca).connect(fx.ringWet).connect(ringOut);
    // delay de ida y vuelta: izquierda, derecha, y la repetición (filtrada y algo
    // saturada) vuelve a la izquierda
    const delayOut = g(1);
    ringOut.connect(delayOut);
    const mono = g(1);
    mono.channelCount = 1;
    mono.channelCountMode = 'explicit';
    fx.dL = ctx.createDelay(2);
    fx.dR = ctx.createDelay(2);
    fx.dL.delayTime.value = fx.dR.delayTime.value = 0.32;
    fx.delayFb = g(0.4);
    fx.delayTone = bq('lowpass', 4300, 0.5);
    const sat = ctx.createWaveShaper();
    {
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 1.5);
      sat.curve = curve;
    }
    ringOut.connect(mono).connect(fx.dL);
    fx.dL.connect(fx.dR);
    fx.dR.connect(fx.delayFb).connect(fx.delayTone).connect(sat).connect(fx.dL);
    const merge = ctx.createChannelMerger(2);
    fx.dL.connect(merge, 0, 0);
    fx.dR.connect(merge, 0, 1);
    fx.delayWet = g(0);
    merge.connect(fx.delayWet).connect(delayOut);
    // reverb propia (su respuesta se genera sólo si se usa)
    const verbOut = g(1);
    delayOut.connect(verbOut);
    fx.verb = ctx.createConvolver();
    fx.verbWet = g(0);
    delayOut.connect(fx.verb).connect(fx.verbWet).connect(verbOut);
    // eq al final: da forma a todo
    const bands = [
      ['lowshelf', 90, 0.7],
      ['peaking', 300, 0.9],
      ['peaking', 1000, 0.9],
      ['peaking', 3500, 0.9],
      ['highshelf', 9000, 0.7],
    ];
    fx.eq = bands.map(([type, f, q]) => bq(type, f, q, 0));
    let node = verbOut;
    for (const b of fx.eq) node = node.connect(b);
    return node;
  }

  // lleva los controles de la pestaña sonido a los nodos
  _applyFx() {
    const fx = this.fx;
    const p = this.fxParams;
    if (!fx || !p) return;
    const t = 0.03;
    // mezcla a potencia constante: [seco, mojado]
    const ep = (m) => [Math.cos((m * Math.PI) / 2), Math.sin((m * Math.PI) / 2)];
    let [dry, wet] = ep(p.metal.mix);
    this._glide(fx.metalDry.gain, dry, t);
    this._glide(fx.metalWet.gain, this.metalNode ? wet : 0, t);
    if (this.metalNode) {
      this._glide(this.metalNode.parameters.get('feedback'), 0.6 + 0.385 * p.metal.res, t);
      this._glide(this.metalNode.parameters.get('damp'), 0.9 * (1 - p.metal.tone), t);
    }
    [dry, wet] = ep(p.ring.mix);
    if (fx.ringOsc.type !== p.ring.wave) fx.ringOsc.type = p.ring.wave;
    // cada onda modula con otra energía: se compensa para que la mezcla no cambie el nivel
    const ringComp = { sine: 1.41, square: 1, sawtooth: 1.5 }[p.ring.wave] || 1;
    this._glide(fx.ringDry.gain, dry, t);
    this._glide(fx.ringWet.gain, wet * ringComp, t);
    this._glide(fx.delayWet.gain, p.delay.mix, t);
    this._glide(fx.dL.delayTime, p.delay.time, 0.06);
    this._glide(fx.dR.delayTime, p.delay.time, 0.06);
    this._glide(fx.delayFb.gain, p.delay.fb * 0.95, t);
    this._glide(fx.delayTone.frequency, p.delay.toneHz, t);
    this._glide(fx.verbWet.gain, p.reverb.mix, t);
    this._fxVerb();
    p.eq.forEach((db, i) => this._glide(fx.eq[i].gain, db, t));
    this._tuneFx(true);
  }

  // metal y anillo: la nota de la cara por su octava (al cambiar, salto, no deslizamiento)
  _tuneFx(force = false) {
    const fx = this.fx;
    const p = this.fxParams;
    if (!fx || !p) return;
    if (!this._fxNote) this._fxNote = fold3(this.f0 * 2, 110);
    const mf = this._fxNote * 2 ** p.metal.oct;
    const rf = this._fxNote * 2 ** p.ring.oct;
    if (force || mf !== this._metalF) {
      this._metalF = mf;
      this.metalNode?.port.postMessage({ freq: mf });
    }
    if (force || rf !== this._ringF) {
      this._ringF = rf;
      fx.ringOsc.frequency.setTargetAtTime(rf, this.ctx.currentTime, 0.008);
    }
    this.fxTune = { metal: noteName(mf), ring: noteName(rf) };
  }

  // la reverb de los efectos: su respuesta se rehace al cambiar tamaño o tono (sin mezcla,
  // no se hace: no gasta)
  _fxVerb() {
    const p = this.fxParams.reverb;
    if (p.mix <= 0) return;
    const key = `${p.size.toFixed(2)}|${p.tone.toFixed(2)}`;
    if (key === this._fxVerbKey) return;
    clearTimeout(this._fxVerbTimer);
    this._fxVerbTimer = setTimeout(() => {
      this._fxVerbKey = key;
      // más tono, cola más brillante
      this.fx.verb.buffer = this._impulse(p.size, {
        length: Math.min(11, p.size * 1.1) + 0.012, pre: 0.012, open: 0.12 + 0.85 * p.tone, fade: p.size * 0.6, floor: 0.03,
      });
    }, this._fxVerbKey ? 200 : 0);
  }
}
