import React from 'react';

interface FormGroupProps {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
  hint?: string;
  error?: string;
}

export const FormGroup: React.FC<FormGroupProps> = ({ label, htmlFor, children, hint, error }) => {
  return (
    <div className="form-group">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <small className="form-hint">{hint}</small>}
      {error && <small className="form-error">{error}</small>}
    </div>
  );
};
