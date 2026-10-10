export interface ContextLossHandlers {
  onLost: () => void;
  onRestored: () => void;
}

/**
 * Reports when the browser drops this canvas's WebGL context and when it gives it back. On loss the
 * default is prevented, so the browser is allowed to restore the context. Returns a disposer.
 */
export function watchContextLoss(
  canvas: HTMLCanvasElement,
  handlers: ContextLossHandlers,
): () => void {
  const lost = (event: Event) => {
    event.preventDefault();
    handlers.onLost();
  };
  const restored = () => {
    handlers.onRestored();
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}
