import { resolve } from 'path'

import { defineConfig } from 'vite'

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  esbuild: {
    jsxFactory: 'h',
    jsxFragment: 'h.f',
    jsxInject: `import { h } from 'omi'`,
    drop: ['console', 'debugger'],
  },
  resolve: {
    alias: {
      '@': resolve('./src/'),
      '@/components': resolve('./src/components'),
      '@/styles': resolve('./src/styles'),
    },
  },
  // 开发服务器配置
  server: {
    port: 3000,
    open: true,
    cors: true,

    headers: {
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Opener-Policy': 'same-origin',
    },
  },
  // 构建配置优化
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          // 将Konva.js单独打包，因为它比较大
          konva: ['konva'],
          // 将Omi相关库单独打包
          omi: ['omi'],
        },
      },
    },
  },
  // 优化依赖预构建
  optimizeDeps: {
    include: ['konva', 'omi', 'uuid'],
  },

  // 添加 WASM 支持
  assetsInclude: ['**/*.wasm'],
})
