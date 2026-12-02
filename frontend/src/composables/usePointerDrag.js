import { onBeforeUnmount } from 'vue';

export function usePointerDrag({ hitTest, drop, clear, ghostClass = '' }) {
  let gesture, ghost, scrollFrame;
  let suppressed, suppressUntil = 0;

  function targetAt(x, y) {
    return hitTest(document.elementFromPoint?.(x, y), gesture.payload);
  }

  function scroll() {
    if (!gesture?.active) return;
    const edge = 90, y = gesture.y;
    const delta = y < edge ? -Math.min(18, (edge - y) / 4) : y > window.innerHeight - edge ? Math.min(18, (y - window.innerHeight + edge) / 4) : 0;
    if (delta) { window.scrollBy(0, delta); targetAt(gesture.x, y); }
    scrollFrame = requestAnimationFrame(scroll);
  }

  function move(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const { clientX: x, clientY: y } = event;
    Object.assign(gesture, { x, y });
    if (!gesture.active && Math.hypot(x - gesture.startX, y - gesture.startY) > 8) {
      gesture.active = true;
      ghost = gesture.source.cloneNode(true);
      if (ghostClass) ghost.classList.add(ghostClass);
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      Object.assign(ghost.style, {
        position: 'fixed', top: '0', left: '0', zIndex: '9999', pointerEvents: 'none', opacity: '.65',
        width: gesture.source.getBoundingClientRect().width + 'px',
        height: gesture.source.getBoundingClientRect().height + 'px',
      });
      document.body.appendChild(ghost);
      scrollFrame = requestAnimationFrame(scroll);
    }
    if (!gesture.active) return;
    event.preventDefault();
    ghost.style.transform = 'translate(' + (x + 14) + 'px, ' + (y + 14) + 'px)';
    targetAt(x, y);
  }

  function cancel() {
    const current = gesture;
    gesture = undefined;
    cancelAnimationFrame(scrollFrame);
    if (current?.pointerId != null && document.documentElement.hasPointerCapture?.(current.pointerId)) {
      document.documentElement.releasePointerCapture(current.pointerId);
    }
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', keydown);
    ghost?.remove();
    ghost = undefined;
    clear?.();
    if (current?.active) {
      suppressed = current.key;
      suppressUntil = Date.now() + 400;
    }
  }

  function keydown(event) { if (event.key === 'Escape') cancel(); }
  function finish(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const { active, payload } = gesture;
    const target = active ? targetAt(event.clientX, event.clientY) : null;
    cancel();
    if (target != null) drop(payload, target);
  }

  function begin(event, source, key, payload) {
    if (!source || gesture || event.isPrimary === false || event.button !== 0) return;
    const { pointerId, clientX: startX, clientY: startY } = event;
    gesture = { pointerId, startX, startY, source, key, payload, active: false };
    if (document.documentElement.setPointerCapture && pointerId != null) {
      try { document.documentElement.setPointerCapture(pointerId); } catch { /* Window listeners still handle the gesture. */ }
    }
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', keydown);
  }

  onBeforeUnmount(cancel);
  return { begin, suppressClick: (event, key) => Boolean(event?.detail && key === suppressed && Date.now() < suppressUntil) };
}
