import { useEffect, useRef } from "react";

const HOLD_DELAY = 500;
const MOVE_TOLERANCE = 10;

export default function useTouchDraw(
  containerRef,
  enabled,
  { onStart, onMove, onEnd, onCancel }
) {
  const callbacks = useRef({ onStart, onMove, onEnd, onCancel });
  useEffect(() => {
    callbacks.current = { onStart, onMove, onEnd, onCancel };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;

    let gesture = null;
    let timer = null;

    const cancel = () => {
      clearTimeout(timer);
      timer = null;
      const wasActive = gesture?.active;
      gesture = null;
      if (wasActive) callbacks.current.onCancel();
    };

    const start = (event) => {
      cancel();
      if (
        event.touches.length !== 1 ||
        !event.target.closest("[data-page-number]") ||
        event.target.closest(
          ".signYourselfBlock, input, textarea, select, button, a, [contenteditable='true'], [role='dialog']"
        )
      )
        return;
      const touch = event.touches[0];
      gesture = {
        identifier: touch.identifier,
        clientX: touch.clientX,
        clientY: touch.clientY,
        target: event.target,
        active: false
      };
      timer = setTimeout(() => {
        gesture.active = true;
        callbacks.current.onStart(gesture);
      }, HOLD_DELAY);
    };

    const move = (event) => {
      if (!gesture) return;
      if (event.touches.length !== 1) {
        cancel();
        return;
      }
      const touch = event.touches[0];
      if (touch.identifier !== gesture.identifier) {
        cancel();
        return;
      }
      if (!gesture.active) {
        if (
          Math.hypot(
            touch.clientX - gesture.clientX,
            touch.clientY - gesture.clientY
          ) > MOVE_TOLERANCE
        )
          cancel();
        return;
      }
      // Native, non-passive touch events keep drawing alive even when the
      // browser cancels pointer events to begin its default pan gesture.
      if (!event.cancelable) {
        cancel();
        return;
      }
      event.preventDefault();
      callbacks.current.onMove(touch);
    };

    const end = (event) => {
      if (!gesture) return;
      const touch = Array.from(event.changedTouches).find(
        (point) => point.identifier === gesture.identifier
      );
      if (!touch) return;
      if (gesture.active) {
        if (event.cancelable) event.preventDefault();
        callbacks.current.onEnd(touch);
        gesture.active = false;
      }
      cancel();
    };

    const contextMenu = (event) => {
      if (gesture) event.preventDefault();
    };

    container.addEventListener("touchstart", start, { passive: true });
    container.addEventListener("touchmove", move, { passive: false });
    container.addEventListener("touchend", end, { passive: false });
    container.addEventListener("touchcancel", cancel);
    container.addEventListener("contextmenu", contextMenu);
    window.addEventListener("blur", cancel);
    return () => {
      cancel();
      container.removeEventListener("touchstart", start);
      container.removeEventListener("touchmove", move);
      container.removeEventListener("touchend", end);
      container.removeEventListener("touchcancel", cancel);
      container.removeEventListener("contextmenu", contextMenu);
      window.removeEventListener("blur", cancel);
    };
  }, [containerRef, enabled]);
}
