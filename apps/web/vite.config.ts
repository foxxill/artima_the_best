import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Позволяет держать API на другом порту (например, если 3000 занят
  // зарезервированным диапазоном Windows): VITE_API_PROXY_TARGET в .env.local.
  const apiTarget = loadEnv(mode, process.cwd(), '').VITE_API_PROXY_TARGET || 'http://localhost:3000';

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        // Cookie авторизации остаётся same-origin: браузер видит только localhost:5173,
        // поэтому CORS и SameSite-ограничения в разработке не мешают.
        '/api': { target: apiTarget },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
