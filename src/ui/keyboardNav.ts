import { useEffect, useRef, type KeyboardEvent } from 'react';

const ITEMS = '[role="menuitem"]:not(:disabled)';

function items(menu: HTMLElement | null): HTMLElement[] {
  return menu ? [...menu.querySelectorAll<HTMLElement>(ITEMS)] : [];
}

/**
 * Keyboard behaviour of a menu: the first item takes the focus when it opens, the arrows, Home and End
 * move between items (wrapping), Escape closes and gives the focus back to the button, and Tab closes
 * it and carries on from the button. Spread the result on the element with `role="menu"`.
 */
export function useMenu<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Items are reached with the arrows, so Tab does not have to walk through all of them.
    for (const item of ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []) item.tabIndex = -1;
    items(ref.current)[0]?.focus();
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<T>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      opener.current?.focus();
      close();
      return;
    }
    if (e.key === 'Tab') {
      opener.current?.focus(); // the Tab then moves on from the button, not from a removed item
      close();
      return;
    }
    const list = items(ref.current);
    if (list.length === 0) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === 'ArrowDown') next = (at + 1) % list.length;
    else if (e.key === 'ArrowUp') next = at <= 0 ? list.length - 1 : at - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    if (next === null) return;
    e.preventDefault();
    list[next]!.focus();
  };

  return { ref, onKeyDown };
}

/**
 * Arrow keys for a row of tabs (ARIA tabs pattern): Left and Right move to the previous or next tab,
 * wrapping, Home and End go to the ends, and the tab that gets the focus is also selected.
 * Put it on the element with `role="tablist"`.
 */
export function tablistKeys(e: KeyboardEvent<HTMLElement>): void {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const at = tabs.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  let next: number | null = null;
  if (e.key === 'ArrowRight') next = (at + 1) % tabs.length;
  else if (e.key === 'ArrowLeft') next = (at - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = tabs.length - 1;
  if (next === null) return;
  e.preventDefault();
  tabs[next]!.focus();
  tabs[next]!.click();
}
