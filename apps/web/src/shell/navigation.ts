import { useSyncExternalStore } from 'react';

/**
 * The address bar as a store. Links that stay on the site call `navigateTo`, which pushes the new
 * address and tells every subscriber. Back and forward tell them through `popstate`.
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

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('popstate', onPopState);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', onPopState);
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
