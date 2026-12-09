import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3000,
    https: existsSync('192.168.1.22+2-key.pem') && existsSync('192.168.1.22+2.pem')
      ? {
          key: readFileSync('192.168.1.22+2-key.pem'),
          cert: readFileSync('192.168.1.22+2.pem')
        }
      : false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        room: resolve(__dirname, 'room.html')
      }
    }
  }
});
