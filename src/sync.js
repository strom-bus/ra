// Channel between the main window and the form window (viewer.html).
// Small events are sent (splats, undo, clear), not the geometry:
// each window computes its own form from the same field.

const CHANNEL = 'ra-form';

export function createSync(onMessage) {
  if (typeof BroadcastChannel === 'undefined') {
    return { post() {} };
  }
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e) => onMessage(e.data);
  return { post: (msg) => ch.postMessage(msg) };
}
