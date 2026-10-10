/**
 * Scrolls to a section of the current page and moves focus to its first heading, so a keyboard reader
 * lands on the section. Returns false when the page has no such section, and the link then works as a
 * plain fragment link.
 */
export function scrollToSection(id: string): boolean {
  const target = document.getElementById(id);
  if (target === null) {
    return false;
  }
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  target.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  return true;
}
