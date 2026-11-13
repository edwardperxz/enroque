import logger from './logger.js';

/**
 * Envío de correos con Resend (API HTTPS: Railway bloquea SMTP en los planes Trial y Hobby).
 * Variables: RESEND_API_KEY y EMAIL_FROM (p. ej. "ENROQUE <no-reply@enroque.lat>").
 */
export const emailConfigured = () => !!process.env.RESEND_API_KEY;

export async function sendEmail(params: { to: string; subject: string; html: string; text: string }): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('El envío de correos no está configurado (falta RESEND_API_KEY)');
  const from = process.env.EMAIL_FROM || 'ENROQUE <no-reply@enroque.lat>';

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [params.to], subject: params.subject, html: params.html, text: params.text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    logger.error(`Resend respondió ${res.status}: ${body.slice(0, 300)}`);
    throw new Error(`No se pudo enviar el correo (Resend ${res.status})`);
  }
}

/** Escapa texto para meterlo en el HTML del correo. */
export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
