/**
 * Worker de Cloudflare del panel de administración.
 *
 * Vive en el subdominio secreto (Workers → Dominios personalizados) y reenvía todo al
 * servidor de Railway añadiendo la clave ADMIN_GATE_SECRET, que es lo que hace que el
 * servidor sirva el panel. Railway no permite más dominios propios en el plan actual.
 *
 * Variables del Worker:
 *   ORIGIN             URL del servicio en Railway, p. ej. https://enroque-production.up.railway.app
 *   ADMIN_GATE_SECRET  (secreto) la misma clave que la variable ADMIN_GATE_SECRET de Railway
 */
export default {
  async fetch(request, env) {
    if (!env.ORIGIN || !env.ADMIN_GATE_SECRET) {
      return new Response('Panel no configurado', { status: 503 });
    }
    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, env.ORIGIN);

    const headers = new Headers(request.headers);
    // El cliente no puede colar su propia clave ni su propia IP: se sobrescriben siempre.
    headers.set('x-admin-gate', env.ADMIN_GATE_SECRET);
    headers.set('x-admin-client-ip', request.headers.get('cf-connecting-ip') || '');
    headers.delete('host');

    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;

    const res = await fetch(target.toString(), init);
    return new Response(res.body, res);
  },
};
