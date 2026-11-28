import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
export default defineConfig({ test: {
  include: ['server/tests/**/*.test.js'],
  fileParallelism: false,
  testTimeout: 30000,
  hookTimeout: 30000,
} });
