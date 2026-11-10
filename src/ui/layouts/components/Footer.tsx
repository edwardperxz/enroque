import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export const Footer: React.FC = () => {
  const { t } = useTranslation();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="main-footer">
      <div className="footer-container">
        <div className="footer-section">
          <div className="footer-logo">
            <img src="/wordmark.svg" alt="ENROQUE" className="footer-wordmark" />
          </div>
          <p>{t('layout:footer.tagline')}</p>
        </div>

        <div className="footer-section">
          <h4>{t('layout:footer.sections.play')}</h4>
          <ul>
            <li><Link to="/rooms/create">{t('layout:footer.play.createGame')}</Link></li>
            <li><Link to="/dashboard">{t('layout:footer.play.joinGame')}</Link></li>
            <li><Link to="/matchmaking">{t('layout:footer.play.searchOnline')}</Link></li>
            <li><Link to="/play-ai">{t('layout:footer.play.playVsAI')}</Link></li>
          </ul>
        </div>

        <div className="footer-section">
          <h4>{t('layout:footer.sections.community')}</h4>
          <ul>
            <li><Link to="/rankings">{t('layout:footer.community.rankings')}</Link></li>
            <li><Link to="/rules">{t('layout:footer.community.rules')}</Link></li>
            <li><Link to="/about">{t('layout:footer.community.about')}</Link></li>
          </ul>
        </div>

        <div className="footer-section">
          <h4>{t('layout:footer.sections.legal')}</h4>
          <ul>
            <li><Link to="/about">{t('layout:footer.legal.privacy')}</Link></li>
            <li><Link to="/about">{t('layout:footer.legal.terms')}</Link></li>
            <li><Link to="/about">{t('layout:footer.legal.contact')}</Link></li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <p>&copy; {currentYear} {t('layout:footer.copyright')}</p>
      </div>
    </footer>
  );
};
