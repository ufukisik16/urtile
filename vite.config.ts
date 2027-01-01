import { defineConfig } from 'vitest/config'

/**
 * The built page may load its own files and nothing else, and may send nothing.
 * A worker loaded from a file would not be bound by this. One made from a blob is, so the worker is built into the page.
 */
const POLICY = [
  "default-src 'none'", "script-src 'self'", "worker-src blob:", "style-src 'self'", "font-src 'self'",
  "img-src 'self' blob: data:", "connect-src 'none'", "form-action 'none'", "base-uri 'none'",
].join('; ')

export default defineConfig({
  plugins: [{
    name: 'policy',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
  }],
  // Relative paths, so the built site works from any folder.
  base: './',
  worker: { format: 'es' },
  test: { include: ['test/**/*.test.ts'], testTimeout: 60_000 },
})
