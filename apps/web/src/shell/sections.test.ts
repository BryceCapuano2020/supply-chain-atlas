import { afterEach, describe, expect, it } from 'vitest';

import { focusLandmark } from './sections';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('focusLandmark', () => {
  it('focuses a landmark that is on the page already, and gives a non-heading landmark a stop', async () => {
    document.body.innerHTML = '<div id="controls"><button>Next</button></div>';
    await expect(focusLandmark('controls')).resolves.toBe(true);
    expect(document.activeElement?.id).toBe('controls');
    expect(document.getElementById('controls')?.getAttribute('tabindex')).toBe('-1');
  });

  it('waits for a lazy landmark to mount, then focuses its heading', async () => {
    const reveal = focusLandmark('parts');
    setTimeout(() => {
      document.body.innerHTML = '<section id="parts"><h2>Parts</h2></section>';
    }, 10);
    await expect(reveal).resolves.toBe(true);
    expect(document.activeElement?.tagName).toBe('H2');
    expect(document.activeElement?.textContent).toBe('Parts');
  });

  it('gives up after its wait, and leaves the page as it is', async () => {
    document.body.innerHTML = '<p>Nothing here</p>';
    await expect(focusLandmark('never', 20)).resolves.toBe(false);
    expect(document.body).toHaveTextContent('Nothing here');
  });
});
