import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@web-shared': path.resolve(__dirname, '../web-shared'),
    },
  },
  server: {
    port: 5174,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
    watch: {
      ignored: ['**/dist.zip', '**/*.pdf'],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:5209',
        changeOrigin: true,
      },
      // Same-origin proxy so canvas can use live-site profile photos without tainting
      '/php-site': {
        target: 'https://sharebizz.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/php-site/, ''),
      },
    },
  },
})
