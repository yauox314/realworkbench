"use client";

import React, { useEffect, useRef, useState } from "react";

interface ResizeHandleProps {
  ariaLabel: string;
  className?: string;
  onDragStart?: () => void;
  onDragMove: (deltaX: number) => void;
  onDragEnd?: () => void;
  onStep?: (deltaX: number) => void;
  onReset?: () => void;
}

/**
 * Draggable vertical separator between side-by-side panels. Supports pointer
 * dragging, keyboard arrow stepping, and double-click to reset default size.
 */
export function ResizeHandle({
  ariaLabel,
  className = "hidden lg:flex",
  onDragStart,
  onDragMove,
  onDragEnd,
  onStep,
  onReset,
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef(0);
  const callbacksRef = useRef({ onDragMove, onDragEnd });
  callbacksRef.current = { onDragMove, onDragEnd };

  useEffect(() => {
    if (!dragging) return;

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handleMove = (e: PointerEvent) => {
      callbacksRef.current.onDragMove(e.clientX - startXRef.current);
    };

    const handleUp = () => {
      setDragging(false);
      callbacksRef.current.onDragEnd?.();
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [dragging]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    startXRef.current = e.clientX;
    onDragStart?.();
    setDragging(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onStep?.(-24);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onStep?.(24);
    }
  };

  return (
    <div
      role="separator"
      aria-label={ariaLabel}
      aria-orientation="vertical"
      tabIndex={0}
      title="Drag to resize (double-click to reset)"
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className={`group relative z-20 -mx-1 w-2 shrink-0 cursor-col-resize select-none items-center justify-center outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${className}`}
    >
      <div
        className={`h-full w-0.5 transition-colors ${
          dragging ? "bg-sky-400" : "bg-transparent group-hover:bg-sky-400/80"
        }`}
      />
      <div
        className={`pointer-events-none absolute flex h-8 w-1 items-center justify-center rounded-full transition-opacity ${
          dragging
            ? "bg-sky-300 opacity-100"
            : "bg-slate-600/80 opacity-0 group-hover:opacity-100"
        }`}
      />
    </div>
  );
}
