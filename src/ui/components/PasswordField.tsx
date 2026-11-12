import React, { useState } from 'react';
import { Eye, EyeSlash } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';

interface PasswordFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  minLength?: number;
  showPassword?: boolean;
  onTogglePassword?: () => void;
  'aria-label'?: string;
}

export const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  value,
  onChange,
  placeholder,
  required = false,
  disabled = false,
  autoComplete = 'current-password',
  minLength,
  showPassword = false,
  onTogglePassword,
  'aria-label': ariaLabel,
}) => {
  const { t } = useTranslation();
  const [internalShow, setInternalShow] = useState(false);
  const isShowing = onTogglePassword ? showPassword : internalShow;
  const handleToggle = onTogglePassword || (() => setInternalShow(prev => !prev));

  return (
    <div className="password-field">
      <input
        id={id}
        type={isShowing ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        autoComplete={autoComplete}
        minLength={minLength}
        aria-label={ariaLabel}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={handleToggle}
        aria-label={isShowing ? t('auth:password.hide') : t('auth:password.show')}
        tabIndex={-1}
        disabled={disabled}
      >
        {isShowing ? <EyeSlash size={20} weight="bold" /> : <Eye size={20} weight="bold" />}
      </button>
    </div>
  );
};
