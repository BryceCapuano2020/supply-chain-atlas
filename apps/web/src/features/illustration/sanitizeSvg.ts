const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * Elements that can run code, pull in other documents or animate attributes such as href. Also the
 * illustration's own title and description: the page names the figure from the bundle, so the
 * asset's text (and any label it points at) never becomes an accessible name.
 */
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
  'title',
  'desc',
]);

/** Attributes that name an element for assistive technology, which the figure's own name replaces. */
const NAME_ATTRIBUTES = new Set(['aria-label', 'aria-labelledby', 'aria-describedby']);

/** Elements whose only purpose is to load an external resource; dropped when the href is not a fragment. */
const LOADING_ELEMENTS = new Set(['image', 'use']);

/** Attributes that point outside the document, such as `xml:base`, which would rebase every relative link. */
const REMOVED_ATTRIBUTES = new Set(['xml:base']);

const EXTERNAL_URL_IN_VALUE = /url\(\s*['"]?(?!#)/i;
/** A `url(#id)` reference to another element of the same illustration. */
const ID_REFERENCE = /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g;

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
 * Parses SVG text and returns a clean `<svg>` element owned by the current document. When an id
 * prefix is given, every id in the illustration gets it, and every reference to one (`href="#id"`
 * or `url(#id)`) is rewritten to match. The illustration can then sit in the page without its ids
 * meeting the page's own (C14). Throws SvgSanitizeError when the text is not well-formed SVG.
 */
export function sanitizeSvg(text: string, idPrefix = ''): SVGSVGElement {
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
        REMOVED_ATTRIBUTES.has(attributeName) ||
        NAME_ATTRIBUTES.has(attributeName) ||
        isExternalLink ||
        EXTERNAL_URL_IN_VALUE.test(attribute.value)
      ) {
        element.removeAttributeNode(attribute);
      }
    }
  }

  if (idPrefix !== '') {
    prefixIds(root, idPrefix);
  }
  return document.importNode(root, true) as unknown as SVGSVGElement;
}

/** Adds the prefix to every id, and to every fragment reference that names one of those ids. */
function prefixIds(root: Element, prefix: string): void {
  const elements = [root, ...Array.from(root.getElementsByTagName('*'))];
  const ids = new Set(
    elements.map((element) => element.getAttribute('id')).filter((id): id is string => !!id),
  );
  for (const element of elements) {
    for (const attribute of Array.from(element.attributes)) {
      let value = attribute.value;
      if (attribute.name === 'id') {
        value = `${prefix}${value}`;
      } else if (attribute.localName === 'href' && isFragment(value)) {
        const target = value.trim().slice(1);
        if (ids.has(target)) {
          value = `#${prefix}${target}`;
        }
      } else {
        value = value.replace(ID_REFERENCE, (match: string, id: string) =>
          ids.has(id) ? `url(#${prefix}${id})` : match,
        );
      }
      if (value !== attribute.value) {
        element.setAttribute(attribute.name, value);
      }
    }
  }
}

function hasExternalHref(element: Element): boolean {
  return Array.from(element.attributes).some(
    (attribute) => attribute.localName === 'href' && !isFragment(attribute.value),
  );
}
