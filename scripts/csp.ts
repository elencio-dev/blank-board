import type { Plugin } from 'vite';

/**
 * What the page may load. Scripts only from our own origin (so a `javascript:` link or an injected
 * handler cannot run), no plugins, no base tag, and no network except our own files.
 * The text reader runs in a worker started from our own files. Styles allow inline because React and MathJax set inline styles.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Adds the policy to the built page. Not in dev: the dev server injects inline scripts. */
export function cspPlugin(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: (html: string) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}
