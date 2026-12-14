import { defineConfig } from '@playwright/test';

// These tests drive the production build (with its Content-Security-Policy) in a real browser,
// which the jsdom unit tests cannot do: layout, focus rings, MathJax loading, dragging with a mouse.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1280, height: 800 } },
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false, timeout: 120_000 },
});
