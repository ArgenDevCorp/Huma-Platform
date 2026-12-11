// Standalone copies of on-screen charts (PNG / SVG downloads). On screen the charts use the
// theme's CSS variables (`var(--foreground)`); a downloaded file has no stylesheet, so every
// variable is replaced by its resolved value or the labels and axes would lose their color.

const VAR_RE = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g;

/**
 * Replaces every `var(--name)` / `var(--name, fallback)` in `markup` with `resolve(name)`,
 * the fallback when it resolves to nothing, or leaves it as is when neither exists.
 */
export function inlineCssVars(markup: string, resolve: (name: string) => string): string {
  let out = markup;
  // Fallbacks can nest variables: repeat until nothing changes (bounded).
  for (let i = 0; i < 5; i++) {
    const next = out.replace(VAR_RE, (match, name: string, fallback?: string) => {
      const value = resolve(name).trim();
      if (value) return value;
      return fallback !== undefined ? fallback.trim() : match;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}
