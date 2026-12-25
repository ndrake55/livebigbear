import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Lets a test load a page's or an address's own code, which imports from '@/lib/...'.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '') } },
});
