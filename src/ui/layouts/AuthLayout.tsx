import React, { useLayoutEffect, useRef } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lightning, Robot, Trophy } from '@phosphor-icons/react';
import { LanguageToggle } from '../components/LanguageToggle';
import { FloatingCardsBg } from '../components/FloatingCardsBg';

/**
 * Layout de las páginas de acceso (login, registro, recuperar contraseña).
 * En escritorio: presentación del juego a la izquierda y formulario a la derecha.
 */
export const AuthLayout: React.FC = () => {
  const { t } = useTranslation(['auth', 'common']);
  const features = [
    { key: 'online', icon: <Lightning size={22} weight="fill" />, color: 'red' },
    { key: 'ai', icon: <Robot size={22} weight="fill" />, color: 'blue' },
    { key: 'ranked', icon: <Trophy size={22} weight="fill" />, color: 'green' },
  ];

  const layoutRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  // Pantalla fija: sin scroll. Si el contenido no cabe en la altura de la ventana
  // (formulario largo, pantalla baja), se reduce todo con zoom hasta que quepa.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add('auth-locked');
    const layout = layoutRef.current;
    const shell = shellRef.current;
    if (!layout || !shell) return () => root.classList.remove('auth-locked');

    let zoom = 1;
    let frame = 0;
    const fit = () => {
      // Con el teclado del móvil abierto la ventana encoge: no reducir mientras se escribe.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && shell.contains(active)) return;
      const cs = getComputedStyle(layout);
      const available = layout.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const natural = shell.getBoundingClientRect().height / zoom;
      if (!natural || available <= 0) return;
      const next = Math.max(0.5, Math.min(1, Math.floor((available / natural) * 100) / 100));
      if (Math.abs(next - zoom) >= 0.01) {
        zoom = next;
        shell.style.setProperty('--auth-zoom', String(zoom));
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };

    fit();
    // El contenido cambia de alto (errores de validación, pestañas, fuentes que cargan).
    const observer = new ResizeObserver(schedule);
    observer.observe(shell);
    window.addEventListener('resize', schedule);
    document.fonts?.ready.then(schedule).catch(() => {});

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      root.classList.remove('auth-locked');
    };
  }, []);

  return (
    <div className="auth-layout" ref={layoutRef}>
      <FloatingCardsBg />
      <div className="auth-background">
        <div className="auth-pattern" />
      </div>

      <div className="auth-shell" ref={shellRef}>
        <aside className="auth-showcase" aria-label="ENROQUE">
          <Link to="/" className="auth-logo" aria-label={t('common:navigation.home')}>
            <img src="/wordmark.svg" alt="ENROQUE" className="auth-wordmark" />
          </Link>
          <h2 className="auth-tagline">{t('auth:layout.tagline')}</h2>
          <p className="auth-pitch">{t('auth:layout.pitch')}</p>

          <ul className="auth-features">
            {features.map((f) => (
              <li key={f.key} className="auth-feature">
                <span className={`auth-mini-card auth-mc--${f.color}`} aria-hidden="true">
                  <span className="auth-mini-oval">{f.icon}</span>
                </span>
                <span>
                  <b>{t(`auth:layout.features.${f.key}.title`)}</b>
                  <small>{t(`auth:layout.features.${f.key}.text`)}</small>
                </span>
              </li>
            ))}
          </ul>

          {/* Mismas cartas que en la partida (.ucv): color plano y óvalo blanco */}
          <div className="auth-fan" aria-hidden="true">
            <div className="ucv blue auth-fan-card">
              <span className="ucv-face">3</span>
            </div>
            <div className="ucv wild auth-fan-card">
              <span className="ucv-face ucv-wild-face">
                <img src="/logo-principal.svg" alt="" className="ucv-wild-logo" />
              </span>
            </div>
            <div className="ucv red auth-fan-card">
              <span className="ucv-face">5</span>
            </div>
            <div className="ucv yellow auth-fan-card">
              <span className="ucv-face ucv-bold">+2</span>
            </div>
          </div>
        </aside>

        <main className="auth-main">
          <Link to="/" className="auth-logo auth-logo--compact" aria-label={t('common:navigation.home')}>
            <img src="/wordmark.svg" alt="ENROQUE" className="auth-wordmark" />
          </Link>

          <div className="auth-card">
            <Outlet />
          </div>

          <nav className="auth-footer-nav">
            <Link to="/rules" className="auth-footer-link">
              {t('auth:layout.readRules')}
            </Link>
            <span className="auth-footer-divider">•</span>
            <Link to="/about" className="auth-footer-link">
              {t('common:navigation.about')}
            </Link>
            <span className="auth-footer-divider">•</span>
            <LanguageToggle />
          </nav>
        </main>
      </div>
    </div>
  );
};
