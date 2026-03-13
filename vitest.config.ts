import { resolve } from 'path'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve('./src/'),
      '@/components': resolve('./src/components'),
      '@/styles': resolve('./src/styles'),
      konva: 'konva/lib/index.js',
    },
  },
  test: {
    include: ['tests/**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    environment: 'jsdom',
  },
})
