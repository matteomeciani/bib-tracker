import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  // the scraper writes data/occupancy.csv; serve it as-is in dev and copy it into the build
  publicDir: 'data',
  plugins: [svelte()],
  test: { include: ['src/**/*.test.ts'] },
})
