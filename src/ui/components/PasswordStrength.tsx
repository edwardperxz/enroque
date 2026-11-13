import React from 'react';
import { useTranslation } from 'react-i18next';

/** Puntuación 0-4: longitud, mayúsculas y minúsculas, números y símbolos. */
export function passwordScore(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  else if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += pw.length >= 8 ? 1 : 0;
  if (pw.length < 6) score = Math.min(score, 1);
  return Math.min(4, score);
}

const LEVELS = ['weak', 'weak', 'fair', 'good', 'strong'] as const;

export const PasswordStrength: React.FC<{ password: string }> = ({ password }) => {
  const { t } = useTranslation();
  if (!password) return null;
  const score = Math.max(1, passwordScore(password));
  const level = LEVELS[score];
  return (
    <div className={`pw-strength pw-strength--${level}`} aria-live="polite">
      <div className="pw-strength-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={i <= score ? 'on' : ''} />
        ))}
      </div>
      <span className="pw-strength-label">
        {t('auth:strength.label')}: <b>{t(`auth:strength.${level}`)}</b>
      </span>
    </div>
  );
};
