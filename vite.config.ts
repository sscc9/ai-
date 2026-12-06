import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      proxy: {
        '/api/volcengine': {
          target: 'https://openspeech.bytedance.com/api/v1/tts',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/volcengine/, '')
        },
        '/api/edge-tts-generate': {
          target: 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/edge-tts-generate/, '/tts')
        },
        '/api/edge-tts-voices': {
          target: 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/edge-tts-voices/, '/voices')
        }
      }
    },
    plugins: [
      tailwindcss(),
      react()
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
