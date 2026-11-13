import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Eye, EyeSlash, WarningCircle, ArrowFatUp, CircleNotch } from '@phosphor-icons/react';

export type FieldStatus = 'ok' | 'error' | 'checking' | null;

interface AuthFieldProps {
  id: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  icon: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  maxLength?: number;
  /** Mensaje de error (rojo). Tiene prioridad sobre okMessage y hint. */
  error?: string | null;
  /** Mensaje de confirmación (verde). */
  okMessage?: string | null;
  hint?: string | null;
  /** Estado que se muestra con un icono a la derecha (no en contraseñas). */
  status?: FieldStatus;
  /** Algo a la derecha de la etiqueta, p. ej. «¿Olvidaste tu contraseña?». */
  labelAction?: React.ReactNode;
  /** Contenido extra bajo el campo (p. ej. el medidor de contraseña). */
  children?: React.ReactNode;
}

/** Campo de los formularios de acceso: icono, estado, errores en línea y aviso de Bloq Mayús. */
export const AuthField: React.FC<AuthFieldProps> = ({
  id,
  label,
  type = 'text',
  icon,
  value,
  onChange,
  onBlur,
  placeholder,
  autoComplete,
  disabled,
  autoFocus,
  maxLength,
  error,
  okMessage,
  hint,
  status = null,
  labelAction,
  children,
}) => {
  const { t } = useTranslation();
  const msgId = useId();
  const [show, setShow] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const isPassword = type === 'password';
  const shownStatus: FieldStatus = error ? 'error' : status;
  const message = error || okMessage || hint;
  const messageKind = error ? 'error' : okMessage ? 'ok' : 'hint';

  const detectCaps = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isPassword && typeof e.getModifierState === 'function') setCapsLock(e.getModifierState('CapsLock'));
  };

  return (
    <div className={`af ${shownStatus ? `af--${shownStatus}` : ''}`}>
      <div className="af-label-row">
        <label htmlFor={id} className="af-label">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="af-control">
        <span className="af-icon" aria-hidden="true">
          {icon}
        </span>
        <input
          id={id}
          type={isPassword && show ? 'text' : type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            setCapsLock(false);
            onBlur?.();
          }}
          onKeyDown={detectCaps}
          onKeyUp={detectCaps}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          autoFocus={autoFocus}
          maxLength={maxLength}
          spellCheck={false}
          autoCapitalize="none"
          aria-invalid={!!error}
          aria-describedby={message ? msgId : undefined}
        />
        {isPassword ? (
          <button
            type="button"
            className="af-eye"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? t('auth:password.hide') : t('auth:password.show')}
            disabled={disabled}
            tabIndex={-1}
          >
            {show ? <EyeSlash size={20} weight="bold" /> : <Eye size={20} weight="bold" />}
          </button>
        ) : (
          shownStatus && (
            <span className="af-status" aria-hidden="true">
              {shownStatus === 'ok' && <CheckCircle size={22} weight="fill" />}
              {shownStatus === 'error' && <WarningCircle size={22} weight="fill" />}
              {shownStatus === 'checking' && <CircleNotch size={20} weight="bold" className="af-spin" />}
            </span>
          )
        )}
      </div>
      {isPassword && capsLock && (
        <p className="af-caps" role="status">
          <ArrowFatUp size={14} weight="fill" /> {t('auth:fields.capsLock')}
        </p>
      )}
      {message && (
        <p id={msgId} className={`af-msg af-msg--${messageKind}`} role={error ? 'alert' : undefined}>
          {error && <WarningCircle size={15} weight="fill" />}
          {!error && okMessage && <CheckCircle size={15} weight="fill" />}
          <span>{message}</span>
        </p>
      )}
      {children}
    </div>
  );
};
