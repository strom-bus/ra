// Motion — shared curves and utilities.
//
// Guidelines (Emil Kowalski):
// - a strong ease-out for everything that enters or responds to the user
// - ease-in-out only for things that are already on screen and move
// - no ease-in in the interface: it feels slow just when the user is watching
// - frequent actions (undo, keyboard) are not animated
// - everything must be interruptible: values are damped toward a target, timelines are not chained

export const EASE_OUT_CSS = 'cubic-bezier(0.23, 1, 0.32, 1)';

// A cubic Bézier identical to the CSS one, so that JS and CSS share exactly the same curve.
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
    // Falls back to bisection if Newton does not converge.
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

// Exponential damping, independent of the frame rate.
// A higher lambda arrives sooner. It is interruptible by nature: only the target changes.
export const damp = (current, target, lambda, dt) =>
  target + (current - target) * Math.exp(-lambda * dt);

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : null;

export const reducedMotion = () => Boolean(reducedQuery && reducedQuery.matches);
