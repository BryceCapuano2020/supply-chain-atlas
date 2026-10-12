import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { inlineInitialStylesheets } from '../../scripts/inline-stylesheets.js';

const temporaryDirectories: string[] = [];

function buildRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'scv-inline-css-'));
  temporaryDirectories.push(root);
  return root;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('inlineInitialStylesheets', () => {
  it('inlines root-based stylesheets in document order without changing CSS asset URLs', () => {
    const assetRoot = buildRoot();
    mkdirSync(join(assetRoot, 'assets'));
    writeFileSync(join(assetRoot, 'assets', 'first.css'), '.a{background:url(/assets/paper.svg)}');
    writeFileSync(join(assetRoot, 'assets', 'second.css'), '.b{color:#222}');
    const html =
      '<head><link rel="stylesheet" crossorigin href="/assets/first.css">' +
      '<link rel="stylesheet" href="/assets/second.css"><link rel="icon" href="/favicon.svg"></head>';

    const output = inlineInitialStylesheets(html, { assetRoot, base: '/' });

    expect(output.indexOf('.a{')).toBeLessThan(output.indexOf('.b{'));
    expect(output).toContain('url(/assets/paper.svg)');
    expect(output).toContain('<link rel="icon" href="/favicon.svg">');
    expect(output).not.toContain('rel="stylesheet"');
  });

  it('resolves subpath assets beneath the build root and leaves unrelated URLs alone', () => {
    const assetRoot = buildRoot();
    mkdirSync(join(assetRoot, 'assets'));
    writeFileSync(join(assetRoot, 'assets', 'site.css'), '.site{display:block}');

    const output = inlineInitialStylesheets(
      '<link rel="stylesheet" href="/atlas/assets/site.css"><link rel="manifest" href="/atlas/manifest.webmanifest">',
      { assetRoot, base: '/atlas/' },
    );

    expect(output).toContain('<style data-inline-stylesheet="1">.site{display:block}</style>');
    expect(output).toContain('<link rel="manifest" href="/atlas/manifest.webmanifest">');
  });

  it('rejects nonlocal paths, traversal, malformed paths, and missing files', () => {
    const assetRoot = buildRoot();
    for (const href of [
      'https://example.org/assets/site.css',
      '/elsewhere/site.css',
      '/assets/%2e%2e/secret.css',
      '/assets/%ZZ.css',
    ]) {
      expect(() =>
        inlineInitialStylesheets(`<link rel="stylesheet" href="${href}">`, { assetRoot }),
      ).toThrow(/stylesheet/);
    }
    expect(() =>
      inlineInitialStylesheets('<link rel="stylesheet" href="/assets/missing.css">', {
        assetRoot,
      }),
    ).toThrow(/cannot read stylesheet/);
  });

  it('prevents CSS content from closing the generated style element', () => {
    const assetRoot = buildRoot();
    mkdirSync(join(assetRoot, 'assets'));
    writeFileSync(
      join(assetRoot, 'assets', 'hostile.css'),
      'a{content:"</style><script>bad</script>"}',
    );

    const output = inlineInitialStylesheets('<link rel="stylesheet" href="/assets/hostile.css">', {
      assetRoot,
    });

    expect(output).toContain('<\\/style><script>bad</script>');
    expect(output).not.toContain('</style><script>');
    expect(output.endsWith('</style>')).toBe(true);
  });
});
