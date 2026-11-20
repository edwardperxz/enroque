/**
 * Globales del navegador que aparecen en ../src/config/constants.ts (empaquetado
 * con el rival automático). En el servidor nunca se usan: solo existen para que
 * `tsc` compruebe esos módulos compartidos.
 */
interface ImportMeta {
  readonly env: Record<string, string | undefined>;
}
declare const window: { location?: { origin?: string } } | undefined;
