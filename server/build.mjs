/**
 * Build de producción del servidor.
 *
 * Los tipos los comprueba `tsc --noEmit`; aquí esbuild genera dist/index.js con
 * todo el código propio empaquetado, incluido el motor del juego de ../src (reglas
 * e IA que usa el rival automático), que tsc no podía emitir fuera de rootDir.
 * Las dependencias de node_modules quedan como imports externos.
 */
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: true,
  logLevel: 'info',
};

await build({ ...common, entryPoints: ['src/index.ts'], outfile: 'dist/index.js' });
// Hilo de búsqueda de la IA (ver src/bot/search.ts)
await build({ ...common, entryPoints: ['src/bot/search-worker.ts'], outfile: 'dist/bot-search-worker.js' });
