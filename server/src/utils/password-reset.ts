import { createHash, randomBytes } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { escapeHtml, sendEmail } from './email.js';

const prisma = new PrismaClient();

export const RESET_TTL_MS = 60 * 60 * 1000; // el enlace vale 1 hora
export const hashResetToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** URL pública de la web para construir el enlace del correo. */
const publicUrl = () =>
  (process.env.PUBLIC_URL || process.env.CLIENT_URL || 'https://enroque.lat').replace(/\/+$/, '');

/**
 * Crea un enlace nuevo (invalida los anteriores sin usar) y lo envía por correo.
 * Devuelve cuándo caduca. Si el correo falla, el enlace se borra.
 */
export async function sendPasswordResetEmail(
  user: { id: string; email: string; username: string },
  requestedBy: 'user' | 'admin',
  ip?: string | null,
): Promise<{ expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + RESET_TTL_MS);

  const [, created] = await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashResetToken(token), requestedBy, ip: ip || null, expiresAt },
    }),
  ]);

  const link = `${publicUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  const name = escapeHtml(user.username);
  const intro =
    requestedBy === 'admin'
      ? 'El equipo de ENROQUE te envía este enlace para que restablezcas tu contraseña.'
      : 'Hemos recibido una solicitud para restablecer la contraseña de tu cuenta.';

  const html = `<!doctype html>
<html lang="es"><body style="margin:0;padding:0;background:#1E1B33;font-family:Nunito,Segoe UI,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1E1B33;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FCEDD6;border:3px solid #1B1830;border-radius:16px;">
        <tr><td style="padding:28px 28px 8px;font-size:26px;font-weight:900;color:#E6262C;letter-spacing:1px;">ENROQUE</td></tr>
        <tr><td style="padding:8px 28px;color:#1B1830;font-size:16px;line-height:1.5;">
          <p style="margin:0 0 12px;">Hola, <b>${name}</b>:</p>
          <p style="margin:0 0 20px;">${intro} Pulsa el botón para elegir una nueva:</p>
          <p style="margin:0 0 24px;"><a href="${link}" style="display:inline-block;background:#E6262C;color:#ffffff;text-decoration:none;font-weight:800;padding:12px 22px;border:3px solid #1B1830;border-radius:10px;">Restablecer contraseña</a></p>
          <p style="margin:0 0 12px;font-size:14px;color:#4a4566;">El enlace caduca en 1 hora y solo se puede usar una vez. Al cambiarla se cerrará tu sesión en todos los dispositivos.</p>
          <p style="margin:0 0 12px;font-size:14px;color:#4a4566;">Si no has pedido esto, ignora este correo: tu contraseña no cambiará.</p>
          <p style="margin:0 0 24px;font-size:12px;color:#6b6688;word-break:break-all;">Si el botón no funciona, copia este enlace en el navegador:<br>${link}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  const text = `Hola, ${user.username}:

${intro}
Abre este enlace para elegir una nueva contraseña (caduca en 1 hora):
${link}

Si no has pedido esto, ignora este correo: tu contraseña no cambiará.
— ENROQUE`;

  try {
    await sendEmail({ to: user.email, subject: 'Restablece tu contraseña de ENROQUE', html, text });
  } catch (error) {
    await prisma.passwordResetToken.delete({ where: { id: created.id } }).catch(() => {});
    throw error;
  }
  return { expiresAt };
}
