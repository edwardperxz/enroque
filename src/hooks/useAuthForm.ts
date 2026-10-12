import { useState, useCallback } from 'react';

interface UseAuthFormOptions {
  onSuccess?: () => void;
  onError?: (error: string) => void;
}

export const useAuthForm = <T extends Record<string, string>>(
  initialValues: T,
  options: UseAuthFormOptions = {}
) => {
  const [values, setValues] = useState<T>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});
  const [globalError, setGlobalError] = useState('');
  const [loading, setLoading] = useState(false);

  const setValue = useCallback(<K extends keyof T>(field: K, value: T[K]) => {
    setValues(prev => ({ ...prev, [field]: value }));
    // Clear field error when user starts typing
    setErrors(prev => ({ ...prev, [field]: undefined }));
    setGlobalError('');
  }, []);

  const setFieldError = useCallback(<K extends keyof T>(field: K, error: string) => {
    setErrors(prev => ({ ...prev, [field]: error }));
  }, []);

  const clearErrors = useCallback(() => {
    setErrors({});
    setGlobalError('');
  }, []);

  const handleSubmit = useCallback(async (
    validate: () => string | null,
    submitAction: () => Promise<void>
  ) => {
    clearErrors();

    const validationError = validate();
    if (validationError) {
      setGlobalError(validationError);
      return;
    }

    setLoading(true);
    try {
      await submitAction();
      options.onSuccess?.();
    } catch (err: any) {
      const errorMessage = err.message || 'Error inesperado';
      setGlobalError(errorMessage);
      options.onError?.(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [clearErrors, options]);

  const isValid = useCallback(() => {
    return Object.values(values).every(val => val.trim() !== '');
  }, [values]);

  return {
    values,
    errors,
    globalError,
    loading,
    setValue,
    setFieldError,
    clearErrors,
    handleSubmit,
    isValid,
    setGlobalError,
  };
};
