import { describe, expect, it } from 'vitest';
import { CSP, cspPlugin } from '../scripts/csp';

describe('Content-Security-Policy', () => {
  it('only allows scripts from our own origin, and no plugins or base tag', () => {
    expect(CSP).toMatch(/script-src 'self'(;|$)/);
    expect(CSP).not.toMatch(/script-src[^;]*unsafe/);
    expect(CSP).toContain("object-src 'none'");
    expect(CSP).toContain("base-uri 'none'");
    expect(CSP).toContain("connect-src 'self'");
  });

  it('lets the text reader start its worker from our own files only', () => {
    expect(CSP).toMatch(/worker-src 'self'(;|$)/);
  });

  it('lets the export draw blob and data images', () => {
    expect(CSP).toMatch(/img-src[^;]*blob:/);
    expect(CSP).toMatch(/img-src[^;]*data:/);
  });

  it('is put in the page only for the production build, because the dev server needs inline scripts', () => {
    expect(cspPlugin().apply).toBe('build');
    const html = '<html><head><meta charset="UTF-8" /></head><body></body></html>';
    const out = (cspPlugin().transformIndexHtml as (h: string) => string)(html);
    expect(out).toContain(`http-equiv="Content-Security-Policy"`);
    expect(out).toContain(CSP);
    expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('</head>'));
  });
});
