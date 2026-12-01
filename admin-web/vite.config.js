import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
export default defineConfig({
    plugins: [react(), tailwindcss()],
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
        extensions: ['.mjs', '.mts', '.ts', '.tsx', '.jsx', '.js'],
    },
    server: {
        port: 5173,
        watch: {
            ignored: ['**/dist.zip'],
        },
        proxy: {
            '/api': {
                target: 'http://localhost:5209',
                changeOrigin: true,
            },
        },
    },
});
