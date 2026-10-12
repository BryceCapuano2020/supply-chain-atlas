import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const STYLESHEET_LINK = /<link\b(?=[^>]*\brel=["']stylesheet["'])[^>]*>/gi;
const HREF = /\bhref=["']([^"']+)["']/i;

/** Inline the built page's initial stylesheets without changing their asset URLs or order. */
export function inlineInitialStylesheets(
  html,
  { assetRoot, base = '/', readAsset = readFileSync },
) {
  const normalizedBase = base.startsWith('/') ? base : `/${base}`;
  const prefix = normalizedBase.endsWith('/') ? normalizedBase : `${normalizedBase}/`;
  let count = 0;

  const output = html.replace(STYLESHEET_LINK, (link) => {
    const match = HREF.exec(link);
    if (!match) throw new Error(`postbuild: stylesheet link has no local href: ${link}`);

    const href = match[1];
    if (
      !href.startsWith(prefix) ||
      href.includes('?') ||
      href.includes('#') ||
      href.includes('\\')
    ) {
      throw new Error(`postbuild: stylesheet href must be a local asset under ${prefix}: ${href}`);
    }

    let assetPath;
    try {
      assetPath = decodeURIComponent(href.slice(prefix.length));
    } catch {
      throw new Error(`postbuild: malformed stylesheet path: ${href}`);
    }
    if (!assetPath || assetPath.split('/').some((part) => part === '.' || part === '..')) {
      throw new Error(`postbuild: unsafe stylesheet path: ${href}`);
    }

    const root = resolve(assetRoot);
    const filePath = resolve(root, assetPath);
    const fromRoot = relative(root, filePath);
    if (fromRoot.startsWith(`..${sep}`) || fromRoot === '..' || isAbsolute(fromRoot)) {
      throw new Error(`postbuild: stylesheet path escapes the build output: ${href}`);
    }

    let css;
    try {
      css = readAsset(filePath, 'utf8');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`postbuild: cannot read stylesheet ${href}: ${detail}`, {
        cause: error,
      });
    }
    if (typeof css !== 'string') throw new Error(`postbuild: stylesheet is not text: ${href}`);

    count += 1;
    const safeCss = css.replace(/<\/style/gi, '<\\/style');
    return `<style data-inline-stylesheet="${count}">${safeCss}</style>`;
  });

  return output;
}
