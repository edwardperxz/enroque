import React, { useMemo } from 'react';
import DOMPurify from 'dompurify';

interface SafeHTMLProps {
  html: string;
  className?: string;
  as?: keyof JSX.IntrinsicElements;
}

/**
 * Componente que renderiza HTML sanitizado usando DOMPurify.
 * Previene ataques XSS al limpiar el contenido antes de renderizarlo.
 */
export const SafeHTML: React.FC<SafeHTMLProps> = ({ html, className, as: Tag = 'div' }) => {
  const sanitizedHtml = useMemo(() => {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'span', 'br', 'ul', 'ol', 'li'],
      ALLOWED_ATTR: ['href', 'target', 'rel', 'class'],
    });
  }, [html]);

  return React.createElement(Tag, {
    className,
    dangerouslySetInnerHTML: { __html: sanitizedHtml },
  });
};
