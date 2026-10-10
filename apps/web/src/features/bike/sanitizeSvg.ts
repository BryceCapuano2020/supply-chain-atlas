const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Elements that can run code, pull in other documents or animate attributes such as href. */
const REMOVED_ELEMENTS = new Set([
  'script',
  'foreignobject',
  'style',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
]);

/** Elements whose only purpose is to load an external resource; dropped when the href is not a fragment. */
const LOADING_ELEMENTS = new Set(['image', 'use']);

const EXTERNAL_URL_IN_VALUE = /url\(\s*['"]?(?!#)/i;

export class SvgSanitizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SvgSanitizeError';
  }
}

function isFragment(value: string): boolean {
  return value.trim().startsWith('#');
}

/**
 * Parses SVG text and returns a clean `<svg>` element owned by the current document.
 * Throws SvgSanitizeError when the text is not well-formed SVG.
 */
export function sanitizeSvg(text: string): SVGSVGElement {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (parsed.getElementsByTagName('parsererror').length > 0) {
    throw new SvgSanitizeError('The illustration is not well-formed SVG.');
  }

  const root = parsed.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== SVG_NAMESPACE) {
    throw new SvgSanitizeError('The illustration root element is not an <svg>.');
  }

  for (const element of [root, ...Array.from(root.getElementsByTagName('*'))]) {
    const name = element.localName.toLowerCase();
    if (REMOVED_ELEMENTS.has(name)) {
      element.remove();
      continue;
    }

    if (LOADING_ELEMENTS.has(name) && hasExternalHref(element)) {
      element.remove();
      continue;
    }

    for (const attribute of Array.from(element.attributes)) {
      const attributeName = attribute.name.toLowerCase();
      const isExternalLink = attribute.localName === 'href' && !isFragment(attribute.value);
      if (
        attributeName.startsWith('on') ||
        isExternalLink ||
        EXTERNAL_URL_IN_VALUE.test(attribute.value)
      ) {
        element.removeAttributeNode(attribute);
      }
    }
  }

  return document.importNode(root, true) as unknown as SVGSVGElement;
}

function hasExternalHref(element: Element): boolean {
  return Array.from(element.attributes).some(
    (attribute) => attribute.localName === 'href' && !isFragment(attribute.value),
  );
}
