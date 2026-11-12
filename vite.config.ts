/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // Cargar variables de entorno del archivo .env
  const env = loadEnv(mode, process.cwd(), '');
  const serverPort = Number(env.VITE_SERVER_PORT) || 5173;
  const apiTarget = env.VITE_API_TARGET || 'http://localhost:3000';

  return {
    plugins: [react()],
    test: {
      // Solo los tests del cliente: fuera dependencias, builds, el servidor (tiene su propia
      // configuración) y los worktrees de .claude/, que son copias del repo.
      include: ['src/**/*.test.{ts,tsx}'],
      exclude: ['**/node_modules/**', '**/dist/**', '.claude/**', 'server/**'],
    },
    // En producción se eliminan los console.log/debug de depuración (se conservan warn/error).
    esbuild: mode === 'production' ? { pure: ['console.log', 'console.debug'] } : undefined,
    build: {
      // three.js (~680 kB) solo se carga en diferido desde el dashboard 3D
      chunkSizeWarningLimit: 700,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            i18n: ['i18next', 'react-i18next'],
            network: ['axios', 'socket.io-client'],
            icons: ['@phosphor-icons/react'],
            three: ['three'],
          },
        },
      },
    },
    server: {
      port: serverPort,
      strictPort: true,
      open: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/socket.io': {
          target: apiTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
  };
});
