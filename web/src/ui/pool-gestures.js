const DRAG_START = 6; // px a pointer must move before a press becomes a drag
const KEY_ZOOM = 1.4;

/**
 * Zoom and pan for the live pool: wheel or trackpad pinch, mouse drag, one-finger drag once
 * zoomed in (before that, a finger scrolls the page), two-finger pinch, and the + and - keys.
 * dragged() is true once after a press that moved, so the click that ends a drag selects nothing.
 */
export function createPoolGestures({ canvas, scene }) {
  const pointers = new Map();
  let moved = 0, wasDrag = false;

  const middle = () => {
    const [a, b] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  // Zoomed in, every touch belongs to the pool; zoomed out, vertical swipes still scroll the page.
  const syncTouch = () => { canvas.style.touchAction = scene.zoomed() ? 'none' : 'pan-y'; };

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // Trackpad pinches arrive as wheel events with ctrlKey and small steps.
    scene.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    syncTouch();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { moved = 0; wasDrag = false; }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 2) {
      const before = middle();
      p.x = e.clientX; p.y = e.clientY;
      const after = middle();
      if (before.d > 0) scene.zoomAt(after.x, after.y, after.d / before.d);
      scene.panBy(after.x - before.x, after.y - before.y);
      moved = Infinity;
      syncTouch();
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    moved += Math.hypot(dx, dy);
    if (moved < DRAG_START) return;
    if (!canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
    scene.panBy(dx, dy);
  });

  // A cancelled press (the page took it over to scroll) is followed by no click.
  const lift = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && moved >= DRAG_START) wasDrag = true;
    if (!pointers.size) moved = 0;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest?.('input, textarea')) return;
    const factor = e.key === '+' || e.key === '=' ? KEY_ZOOM : e.key === '-' ? 1 / KEY_ZOOM : 0;
    if (!factor) return;
    const r = canvas.getBoundingClientRect();
    scene.zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
    syncTouch();
  });

  syncTouch();
  return {
    dragged() {
      const was = wasDrag;
      wasDrag = false;
      return was;
    },
  };
}
