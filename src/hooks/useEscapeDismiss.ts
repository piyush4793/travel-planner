import { useEffect, useRef } from "react";

type Entry = { dismiss: () => void };
const stack: Entry[] = [];

function onEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  top.dismiss();
}

/** One Escape dismisses only the last-opened overlay, including nested portals. */
export function useEscapeDismiss(open: boolean, dismiss: () => void) {
  const latest = useRef(dismiss);
  latest.current = dismiss;
  useEffect(() => {
    if (!open) return;
    const entry: Entry = { dismiss: () => latest.current() };
    if (stack.length === 0) window.addEventListener("keydown", onEscape);
    stack.push(entry);
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      if (stack.length === 0) window.removeEventListener("keydown", onEscape);
    };
  }, [open]);
}
