import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], globalSetup: './tests/preparar.ts', fileParallelism: false, testTimeout: 15000 } })
