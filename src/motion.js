// Movimiento — curvas y utilidades compartidas.
//
// Criterios (Emil Kowalski):
// - ease-out fuerte para todo lo que entra o responde al usuario
// - ease-in-out solo para cosas que ya están en pantalla y se desplazan
// - nada de ease-in en interfaz: se siente lento justo cuando el usuario mira
// - las acciones frecuentes (deshacer, teclado) no se animan
// - todo debe poder interrumpirse: se amortigua hacia un objetivo, no se encadenan timelines

export const EASE_OUT_CSS = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const EASE_IN_OUT_CSS = 'cubic-bezier(0.77, 0, 0.175, 1)';

// Bezier cúbica igual a la de CSS, para que JS y CSS compartan exactamente la misma curva.
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t) => (3 * ax * t + 2 * bx) * t + cx;

  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-5) return sampleY(t);
      const d = slopeX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    // Respaldo por bisección si Newton no converge.
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      if (sampleX(t) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sampleY(t);
  };
}

export const easeOut = cubicBezier(0.23, 1, 0.32, 1);
export const easeInOut = cubicBezier(0.77, 0, 0.175, 1);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// Amortiguación exponencial independiente del framerate.
// lambda alto = llega antes. Es interrumpible por naturaleza: solo cambia el objetivo.
export const damp = (current, target, lambda, dt) =>
  target + (current - target) * Math.exp(-lambda * dt);

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : null;

export const reducedMotion = () => Boolean(reducedQuery && reducedQuery.matches);
