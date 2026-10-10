import { describe, expect, it } from 'vitest';

import { SvgSanitizeError, sanitizeSvg } from './sanitizeSvg';

const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';

function clean(body: string): SVGSVGElement {
  return sanitizeSvg(`<svg ${NS} viewBox="0 0 10 10">${body}</svg>`);
}

describe('sanitizeSvg', () => {
  it('keeps ordinary shapes, groups and ids', () => {
    const svg = clean(
      '<g id="part-frame"><rect x="1" y="1" width="4" height="4" fill="#24221e"/></g>',
    );
    expect(svg.localName).toBe('svg');
    expect(svg.querySelector('#part-frame rect')).not.toBeNull();
  });

  it('removes script elements', () => {
    const svg = clean('<script>window.bad = true</script><rect width="1" height="1"/>');
    expect(svg.querySelector('script')).toBeNull();
    expect(svg.querySelector('rect')).not.toBeNull();
  });

  it('removes foreignObject with its contents', () => {
    const svg = clean('<foreignObject width="10" height="10"><div>hi</div></foreignObject>');
    expect(svg.querySelector('foreignObject')).toBeNull();
    expect(svg).not.toHaveTextContent(/hi/);
  });

  it('removes style elements', () => {
    const svg = clean('<style>@import url(http://example.test/x.css);</style>');
    expect(svg.querySelector('style')).toBeNull();
  });

  it('removes iframe, object and embed elements', () => {
    const svg = clean(
      '<iframe src="https://example.test"/><object data="x.svg"/><embed src="x.svg"/>',
    );
    expect(svg.querySelector('iframe, object, embed')).toBeNull();
  });

  it('removes animation elements, which can retarget href', () => {
    const svg = clean(
      '<a><animate attributeName="href" to="javascript:alert(1)"/></a><set attributeName="href" to="#x"/>',
    );
    expect(svg.querySelector('animate, set')).toBeNull();
  });

  it('removes image elements that point outside the document', () => {
    const svg = clean(
      '<image href="https://example.test/x.png" width="5" height="5"/><image xlink:href="data:image/svg+xml,..." width="5" height="5"/>',
    );
    expect(svg.querySelector('image')).toBeNull();
  });

  it('removes use elements that point outside the document', () => {
    const svg = clean('<use href="https://example.test/sprite.svg#wheel"/>');
    expect(svg.querySelector('use')).toBeNull();
  });

  it('keeps use elements that reference a fragment of the same document', () => {
    const svg = clean('<defs><circle id="wheel" r="1"/></defs><use xlink:href="#wheel"/>');
    const use = svg.querySelector('use');
    expect(use?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('#wheel');
  });

  it('removes event handler attributes', () => {
    const svg = clean('<rect width="1" height="1" onload="alert(1)" onclick="alert(2)"/>');
    const rect = svg.querySelector('rect');
    expect(rect?.hasAttribute('onload')).toBe(false);
    expect(rect?.hasAttribute('onclick')).toBe(false);
  });

  it('removes external href and xlink:href from links but keeps fragments', () => {
    const svg = clean(
      '<a href="https://example.test/"><rect width="1" height="1"/></a>' +
        '<a xlink:href="javascript:alert(1)"><rect width="1" height="1"/></a>' +
        '<a href="#part-frame"><rect width="1" height="1"/></a>',
    );
    const anchors = Array.from(svg.querySelectorAll('a'));
    expect(anchors[0]?.hasAttribute('href')).toBe(false);
    expect(anchors[1]?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBeNull();
    expect(anchors[2]?.getAttribute('href')).toBe('#part-frame');
  });

  it('removes url() paints that load from outside the document', () => {
    const svg = clean(
      '<rect width="1" height="1" fill="url(https://example.test/paint.svg#p)"/>' +
        '<rect width="1" height="1" fill="url(#grad)"/>',
    );
    const rects = Array.from(svg.querySelectorAll('rect'));
    expect(rects[0]?.hasAttribute('fill')).toBe(false);
    expect(rects[1]?.getAttribute('fill')).toBe('url(#grad)');
  });

  it('removes the illustration title, description and the names that point at them', () => {
    const svg = sanitizeSvg(
      `<svg ${NS} viewBox="0 0 10 10" role="img" aria-labelledby="rs7-title" aria-label="RS7">` +
        '<title id="rs7-title">X-LAB RS7 road bike</title><desc>Exploded</desc>' +
        '<g aria-describedby="rs7-title"><rect width="1" height="1"/></g></svg>',
      'p-',
    );
    expect(svg.querySelector('title, desc')).toBeNull();
    expect(svg).not.toHaveAttribute('aria-labelledby');
    expect(svg).not.toHaveAttribute('aria-label');
    expect(svg.querySelector('g')).not.toHaveAttribute('aria-describedby');
    expect(svg).not.toHaveTextContent('RS7');
    expect(svg).toHaveAttribute('role', 'img');
  });

  it('throws on malformed XML', () => {
    expect(() => sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>')).toThrow(
      SvgSanitizeError,
    );
  });

  it('throws when the root element is not an svg', () => {
    expect(() => sanitizeSvg('<html xmlns="http://www.w3.org/1999/xhtml"></html>')).toThrow(
      SvgSanitizeError,
    );
  });

  it('throws when the root is an svg element in the wrong namespace', () => {
    expect(() => sanitizeSvg('<svg xmlns="http://example.test/ns"></svg>')).toThrow(
      SvgSanitizeError,
    );
  });
});
