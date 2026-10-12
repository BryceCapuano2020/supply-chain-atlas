export function inlineInitialStylesheets(
  html: string,
  options: {
    assetRoot: string;
    base?: string;
    readAsset?: (path: string, encoding: 'utf8') => string | Buffer;
  },
): string;
