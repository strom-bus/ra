// Canal entre la ventana principal y la ventana de la forma (viewer.html).
// Se envían eventos pequeños (granos, deshacer, borrar), no la geometría:
// cada ventana calcula su propia forma con el mismo campo.

const CHANNEL = 'ra-form';

export function createSync(onMessage) {
  if (typeof BroadcastChannel === 'undefined') {
    return { post() {} };
  }
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e) => onMessage(e.data);
  return { post: (msg) => ch.postMessage(msg) };
}
