import { useSyncExternalStore } from 'react';

/**
 * The address bar as a store. Links that stay on the site call `navigateTo`, which pushes the new
 * address and tells every subscriber. Back and forward tell them through `popstate`. A control that only
 * changes the view on the page (a filter, a sort) calls `updateLocation`, which moves no focus.
 */
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Set when the reader moves between pages, so the new page takes focus once it has content. */
let focusPending = false;

function onPopState(): void {
  focusPending = true;
  notify();
}

/**
 * One window listener serves every subscriber. It is added with the first subscriber and removed with the last,
 * so one component leaving the page does not stop the others from hearing Back and forward.
 */
function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener('popstate', onPopState);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('popstate', onPopState);
    }
  };
}

/** True once after a move between pages: the caller then moves focus to the new page's main element. */
export function takePendingFocus(): boolean {
  const pending = focusPending;
  focusPending = false;
  return pending;
}

function snapshot(): string {
  return window.location.href;
}

/** The current address, as a string that changes whenever the path, query or hash does. */
export function useLocationHref(): string {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function navigateTo(href: string): void {
  focusPending = true;
  window.history.pushState(null, '', href);
  if (!href.includes('#')) {
    window.scrollTo({ top: 0 });
  }
  notify();
}

export function replaceLocation(href: string): void {
  window.history.replaceState(window.history.state, '', href);
  notify();
}

/**
 * Changes the address for a control on the page, such as a filter. Focus stays where it is and the page
 * does not scroll. `push` adds a history entry, so Back returns to the previous view.
 */
export function updateLocation(href: string, mode: 'push' | 'replace'): void {
  if (mode === 'push') {
    window.history.pushState(null, '', href);
  } else {
    window.history.replaceState(window.history.state, '', href);
  }
  notify();
}
