import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { getContainerScale, handleDeleteWidget } from "../constant/Utils";

const selectedWidgetSelector = "[data-widget-area-selected]";
const widgetId = (signerId, pageNumber, key) =>
  JSON.stringify([signerId, pageNumber, key]);

function getSelectionBounds(container, widgets, scale) {
  const ids = new Set(
    widgets.map(({ signerId, pageNumber, key }) =>
      widgetId(
        signerId == null ? undefined : String(signerId),
        pageNumber,
        String(key)
      )
    )
  );
  const rects = Array.from(container.querySelectorAll("[data-widget-key]"))
    .filter((element) =>
      ids.has(
        widgetId(
          element.dataset.widgetSignerId,
          Number(element.closest("[data-page-number]")?.dataset.pageNumber),
          element.dataset.widgetKey
        )
      )
    )
    .map((element) => element.getBoundingClientRect());
  if (!rects.length) return null;

  const containerRect = container.getBoundingClientRect();
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return {
    left: (left - containerRect.left) / scale,
    top: (top - containerRect.top) / scale,
    width: (right - left) / scale,
    height: (bottom - top) / scale
  };
}

const isEditing = (target) =>
  target instanceof Element &&
  target.closest(
    'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], dialog'
  );

export default function useWidgetAreaSelection({
  enabled,
  containerRef,
  positions,
  setPositions,
  nested,
  scale,
  containerWH,
  pdfOriginalWH,
  clearActiveWidget
}) {
  const overlayRef = useRef(null);
  const gestureRef = useRef(null);
  const suppressClickRef = useRef(false);
  const keepSelectionAfterMove = useRef(false);
  const pendingSelectionRef = useRef(null);
  const [selection, setSelection] = useState(null);
  const selectedWidgets = selection?.widgets;
  const selectedIds = useMemo(
    () =>
      new Set(
        selectedWidgets?.map(({ signerId, pageNumber, key }) =>
          widgetId(signerId, pageNumber, key)
        )
      ),
    [selectedWidgets]
  );

  const endGesture = useCallback(() => {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (gesture?.moveBounds) {
      gesture.target.style.removeProperty("--widget-selection-translate");
    }
    if (gesture?.target.hasPointerCapture?.(gesture.pointerId)) {
      gesture.target.releasePointerCapture(gesture.pointerId);
    }
  }, []);

  const clearSelection = useCallback(() => {
    endGesture();
    keepSelectionAfterMove.current = false;
    pendingSelectionRef.current = null;
    if (overlayRef.current) overlayRef.current.style.display = "none";
    setSelection(null);
  }, [endGesture]);

  const selectAfterPositionUpdate = useCallback(
    (widgets) => {
      if (!enabled || widgets.length < 2) return false;
      pendingSelectionRef.current = widgets;
      return true;
    },
    [enabled]
  );

  useLayoutEffect(() => {
    if (!enabled || !pendingSelectionRef.current) clearSelection();
  }, [enabled, scale, containerWH?.width, pdfOriginalWH, clearSelection]);

  useLayoutEffect(() => {
    // Read the pasted widgets' bounds after their elements have been mounted.
    const widgets = pendingSelectionRef.current;
    pendingSelectionRef.current = null;
    if (widgets && containerRef.current) {
      endGesture();
      const bounds = getSelectionBounds(containerRef.current, widgets, scale);
      if (bounds) {
        keepSelectionAfterMove.current = false;
        setSelection({ widgets, ...bounds });
        return;
      }
    }
    if (!keepSelectionAfterMove.current) clearSelection();
    keepSelectionAfterMove.current = false;
  }, [positions, scale, containerRef, endGesture, clearSelection]);

  const deleteSelection = useCallback(() => {
    if (!enabled || !selection?.widgets.length) return;
    // Apply the entire deletion in one update so history/autosave sees one action.
    setPositions((current) => {
      if (nested) {
        return selection.widgets.reduce(
          (updated, entry) =>
            handleDeleteWidget(
              entry.key,
              entry.signerId,
              entry.pageNumber,
              updated
            ),
          current
        );
      }
      return current
        .map((page) => ({
          ...page,
          pos: page.pos.filter(
            (widget) =>
              !selection.widgets.some(
                (entry) =>
                  entry.pageNumber === page.pageNumber &&
                  entry.key === widget.key
              )
          )
        }))
        .filter((page) => page.pos.length > 0);
    });
    clearActiveWidget?.({});
    clearSelection();
  }, [
    enabled,
    selection,
    nested,
    setPositions,
    clearActiveWidget,
    clearSelection
  ]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        isEditing(event.target) ||
        document.querySelector('[role="dialog"], dialog[open], .op-modal')
      )
        return;
      if (event.key === "Escape") clearSelection();
      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selection?.widgets.length
      ) {
        event.preventDefault();
        deleteSelection();
      }
    };
    const onPointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) clearSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", clearSelection);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", clearSelection);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [enabled, selection, deleteSelection, clearSelection, containerRef]);

  const getMoveBounds = () => {
    const bounds = {
      minX: -Infinity,
      minY: -Infinity,
      maxX: Infinity,
      maxY: Infinity
    };
    for (const widget of containerRef.current.querySelectorAll(
      selectedWidgetSelector
    )) {
      const rect = widget.getBoundingClientRect();
      const page = widget.closest("[data-page-number]").getBoundingClientRect();
      // Intersect each widget's available movement and allow existing overflow
      // to be moved back toward the page.
      bounds.minX = Math.max(bounds.minX, Math.min(0, page.left - rect.left));
      bounds.minY = Math.max(bounds.minY, Math.min(0, page.top - rect.top));
      bounds.maxX = Math.min(bounds.maxX, Math.max(0, page.right - rect.right));
      bounds.maxY = Math.min(
        bounds.maxY,
        Math.max(0, page.bottom - rect.bottom)
      );
    }
    return bounds;
  };

  const getMoveOffset = (event, gesture) => {
    const container = containerRef.current.getBoundingClientRect();
    const { minX, minY, maxX, maxY } = gesture.moveBounds;
    return {
      x:
        Math.max(
          minX,
          Math.min(maxX, event.clientX - container.left - gesture.x)
        ) / scale,
      y:
        Math.max(
          minY,
          Math.min(maxY, event.clientY - container.top - gesture.y)
        ) / scale
    };
  };

  const moveSelection = ({ x, y }) => {
    if (!x && !y) return;
    const movePage = (page, signerId) => {
      if (!page.pos?.length) return page;
      const pageScale = getContainerScale(
        pdfOriginalWH,
        page.pageNumber,
        containerWH
      );
      return {
        ...page,
        pos: page.pos.map((widget) =>
          selectedIds.has(widgetId(signerId, page.pageNumber, widget?.key))
            ? {
                ...widget,
                xPosition: x
                  ? Number(widget.xPosition) + x / pageScale
                  : widget.xPosition,
                yPosition: y
                  ? Number(widget.yPosition) + y / pageScale
                  : widget.yPosition
              }
            : widget
        )
      };
    };

    // Commit the whole move once so the editor can undo it in one step.
    keepSelectionAfterMove.current = true;
    setPositions((current) =>
      nested
        ? current.map((signer) =>
            signer.placeHolder
              ? {
                  ...signer,
                  placeHolder: signer.placeHolder.map((page) =>
                    movePage(page, signer.Id)
                  )
                }
              : signer
          )
        : current.map((page) => movePage(page, undefined))
    );
    setSelection({
      ...selection,
      left: selection.left + x,
      top: selection.top + y
    });
  };

  const updateRectangle = (event) => {
    const gesture = gestureRef.current;
    const container = containerRef.current.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(container.width, event.clientX - container.left)
    );
    const y = Math.max(
      0,
      Math.min(container.height, event.clientY - container.top)
    );
    const bounds = {
      left: Math.min(gesture.x, x),
      top: Math.min(gesture.y, y),
      width: Math.abs(x - gesture.x),
      height: Math.abs(y - gesture.y)
    };
    if (overlayRef.current) {
      Object.assign(overlayRef.current.style, {
        display: "block",
        left: `${bounds.left / scale}px`,
        top: `${bounds.top / scale}px`,
        width: `${bounds.width / scale}px`,
        height: `${bounds.height / scale}px`
      });
    }
    return { bounds, container };
  };

  const onPointerDownCapture = (event) => {
    if (
      !enabled ||
      gestureRef.current ||
      event.target.closest(
        "[data-widget-selection-copy], [data-widget-selection-delete]"
      )
    )
      return;
    suppressClickRef.current = false;
    const modified = event.ctrlKey || event.metaKey;
    const onSelectionArea = event.target === overlayRef.current;
    const moving =
      !modified &&
      selection?.widgets.length > 1 &&
      (onSelectionArea || event.target.closest(selectedWidgetSelector));
    const selecting =
      modified &&
      (onSelectionArea || event.target.closest("[data-page-number]"));
    if (
      (!moving && !selecting) ||
      event.button !== 0 ||
      event.pointerType !== "mouse" ||
      isEditing(event.target) ||
      document.querySelector('[role="dialog"], dialog[open], .op-modal')
    ) {
      clearSelection();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (selecting) {
      clearSelection();
      clearActiveWidget?.({});
    }
    const container = containerRef.current.getBoundingClientRect();
    gestureRef.current = {
      x: event.clientX - container.left,
      y: event.clientY - container.top,
      pointerId: event.pointerId,
      target: event.currentTarget,
      moveBounds: moving ? getMoveBounds() : null
    };
    suppressClickRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (selecting) updateRectangle(event);
  };

  const onPointerMoveCapture = (event) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (gesture.moveBounds) {
      const { x, y } = getMoveOffset(event, gesture);
      gesture.target.style.setProperty(
        "--widget-selection-translate",
        `${x}px ${y}px`
      );
    } else {
      updateRectangle(event);
    }
  };

  const onPointerUpCapture = (event) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (gesture.moveBounds) {
      const offset = getMoveOffset(event, gesture);
      endGesture();
      moveSelection(offset);
      return;
    }

    const { bounds, container } = updateRectangle(event);
    const widgets = [];
    if (bounds.width >= 3 && bounds.height >= 3) {
      for (const element of containerRef.current.querySelectorAll(
        "[data-widget-key]"
      )) {
        const rect = element.getBoundingClientRect();
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          rect.right <= container.left + bounds.left ||
          rect.left >= container.left + bounds.left + bounds.width ||
          rect.bottom <= container.top + bounds.top ||
          rect.top >= container.top + bounds.top + bounds.height
        )
          continue;
        const pageNumber = Number(
          element.closest("[data-page-number]").dataset.pageNumber
        );
        for (const signer of positions || []) {
          if (nested && String(signer.Id) !== element.dataset.widgetSignerId)
            continue;
          const page = (nested ? signer.placeHolder || [] : [signer]).find(
            (entry) => entry.pageNumber === pageNumber
          );
          const widget = page?.pos?.find(
            (entry) => String(entry?.key) === element.dataset.widgetKey
          );
          if (widget) {
            widgets.push({
              key: widget.key,
              signerId: nested ? signer.Id : undefined,
              pageNumber
            });
          }
        }
      }
    }
    endGesture();
    if (widgets.length) {
      setSelection({
        widgets,
        left: bounds.left / scale,
        top: bounds.top / scale,
        width: bounds.width / scale,
        height: bounds.height / scale
      });
    } else {
      clearSelection();
    }
  };

  return {
    overlayRef,
    selection,
    selectAfterPositionUpdate,
    clearSelection,
    deleteSelection,
    isSelected: (key, signerId, pageNumber) =>
      selectedIds.has(widgetId(signerId, pageNumber, key)),
    handlers: {
      onPointerDownCapture,
      onPointerMoveCapture,
      onPointerUpCapture,
      onPointerCancelCapture: clearSelection,
      onLostPointerCapture: (event) => {
        if (gestureRef.current?.pointerId === event.pointerId) clearSelection();
      },
      onClickCapture: (event) => {
        if (!suppressClickRef.current) return;
        suppressClickRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
      onMouseDownCapture: (event) => {
        if (gestureRef.current) event.stopPropagation();
      }
    }
  };
}
