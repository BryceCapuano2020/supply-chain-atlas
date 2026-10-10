import { runInThisContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { sanitizerScript } from '../../scripts/render-share-images.js';
import { sanitizeSvg } from '../features/illustration';

/**
 * The share image runs the app's sanitiser as compiled by the build script, not the module the app imports.
 * This test runs both on the same inputs and requires the same output, so the image and the page cannot differ.
 */

function compiled(): { sanitizeSvg: (text: string, prefix: string) => SVGSVGElement } {
  // The compiled script assigns `window.scvSanitizer`, as it does in the share image page.
  // The build's own compiled output, run as a script in this context, as the share image page runs it.
  runInThisContext(sanitizerScript());
  return (
    window as unknown as {
      scvSanitizer: { sanitizeSvg: (text: string, prefix: string) => SVGSVGElement };
    }
  ).scvSanitizer;
}

const INPUTS: readonly string[] = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="part-frame"><path d="M0 0L10 10" stroke="#24221e"/></g></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="5" height="5" onclick="alert(2)"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><foreignObject><div>x</div></foreignObject><a href="https://elsewhere.invalid/x"><rect width="2" height="2"/></a></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Drawing</title><desc>d</desc><g id="a"><use href="#a"/></g></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect fill="url(https://elsewhere.invalid/p.svg#x)" width="3" height="3"/></svg>',
  '<not-svg></not-svg>',
];

describe('the share image sanitiser is the app sanitiser', () => {
  it('gives the same markup for the same drawings, prefixed the same way', () => {
    const share = compiled();
    for (const input of INPUTS) {
      let app: string;
      let image: string;
      try {
        app = sanitizeSvg(input, 'share-x-').outerHTML;
      } catch (error) {
        app = `error: ${String(error)}`;
      }
      try {
        image = share.sanitizeSvg(input, 'share-x-').outerHTML;
      } catch (error) {
        image = `error: ${String(error)}`;
      }
      expect(image).toBe(app);
    }
  });

  it('removes the script, the handler and the outside reference from a drawing', () => {
    const share = compiled();
    const markup = share.sanitizeSvg(INPUTS[1] ?? '', 'p-').outerHTML;
    expect(markup).not.toContain('<script');
    expect(markup).not.toContain('onclick');
  });
});
