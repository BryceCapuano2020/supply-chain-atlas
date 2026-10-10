/**
 * The URL as a normalised http or https link, or null. Bundle data can then not inject a script
 * URL, and the value written to `href` is the one that was checked (S1).
 */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}
