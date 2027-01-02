"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "./button";

/**
 * A modal dialog on the native element (focus trap, Escape and focus return come
 * with it). On narrow screens it is a sheet from the bottom edge.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  className,
  style,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** What decides the dialog: under what scrolls, so that it is always in sight. */
  footer?: React.ReactNode;
  /** More classes and properties, for a dialog that stands somewhere of its own. */
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      style={style}
      className={`m-0 mt-auto max-h-[85dvh] w-full max-w-none border-0 border-t border-ink bg-raised p-0 text-ink backdrop:bg-black/50 open:flex open:flex-col sm:m-auto sm:max-w-lg sm:rounded-control sm:border ${className ?? ""}`}
    >
      <div className="flex items-start justify-between gap-4 border-b border-hairline py-2 pr-2 pl-5">
        <h2 id={titleId} className="wide self-center text-lg font-bold">
          {title}
        </h2>
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="overflow-y-auto p-5">{children}</div>
      {footer && (
        <div className="flex flex-wrap items-center gap-2 border-t border-hairline px-5 py-3">
          {footer}
        </div>
      )}
    </dialog>
  );
}
