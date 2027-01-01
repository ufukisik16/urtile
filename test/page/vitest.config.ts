import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { expect: { poll: { timeout: 10000 } }, include: ['test/page/*.page.ts'], testTimeout: 90_000, hookTimeout: 60_000, fileParallelism: false } })
