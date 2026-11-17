import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowUp } from '@phosphor-icons/react';
import { smoothScrollTo } from '../../../utils/smoothScroll';

type FooterColor = 'red' | 'blue' | 'green';

const SECTIONS: { key: 'play' | 'community' | 'legal'; color: FooterColor; links: { to: string; key: string }[] }[] = [
  {
    key: 'play',
    color: 'red',
    links: [
      { to: '/rooms/create', key: 'play.createGame' },
      { to: '/dashboard', key: 'play.joinGame' },
      { to: '/matchmaking', key: 'play.searchOnline' },
      { to: '/play-ai', key: 'play.playVsAI' },
    ],
  },
  {
    key: 'community',
    color: 'blue',
    links: [
      { to: '/rankings', key: 'community.rankings' },
      { to: '/rules', key: 'community.rules' },
      { to: '/about', key: 'community.about' },
    ],
  },
  {
    key: 'legal',
    color: 'green',
    links: [
      { to: '/about', key: 'legal.privacy' },
      { to: '/about', key: 'legal.terms' },
      { to: '/about', key: 'legal.contact' },
    ],
  },
];

export const Footer: React.FC = () => {
  const { t } = useTranslation();
  const currentYear = new Date().getFullYear();

  const toTop = () => smoothScrollTo(0);

  return (
    <footer className="sf">
      <div className="sf-inner">
        <div className="sf-brand">
          <Link to="/" className="sf-logo" aria-label="ENROQUE">
            <img src="/logo-mark.svg" alt="" className="sf-logo-mark" />
            <img src="/wordmark-tight.svg" alt="ENROQUE" className="sf-logo-word" />
          </Link>
          <p className="sf-tagline">{t('layout:footer.tagline')}</p>
        </div>

        {SECTIONS.map((section) => (
          <nav key={section.key} className={`sf-col dsh-c-${section.color}`} aria-label={t(`layout:footer.sections.${section.key}`)}>
            <h4 className="sf-col-title">
              <span className="sf-col-card" aria-hidden="true" />
              {t(`layout:footer.sections.${section.key}`)}
            </h4>
            <ul className="sf-list">
              {section.links.map((l) => (
                <li key={l.key}>
                  <Link to={l.to} className="sf-link">{t(`layout:footer.${l.key}`)}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="sf-bottom">
        <p className="sf-copy">&copy; {currentYear} {t('layout:footer.copyright')}</p>
        <button type="button" className="sf-top" onClick={toTop}>
          <ArrowUp size={16} weight="bold" /> {t('layout:footer.backToTop')}
        </button>
      </div>
    </footer>
  );
};
