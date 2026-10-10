/**
 * True when this browser can create a WebGL context. Used to choose the static fallback. The probe
 * context is released at once, since browsers cap how many contexts a page may hold (C15).
 */
export function supportsWebGL(doc: Document = document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (context === null) {
      return false;
    }
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
