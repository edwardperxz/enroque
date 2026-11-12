import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, Link } from 'react-router-dom';
import { tournamentService, Tournament } from '../../services/tournamentService';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { ClipboardText, Sword, Trophy, Users, GameController } from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';

export function TournamentsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    format: 'SINGLE_ELIMINATION',
    maxPlayers: 8,
  });
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    soundManager.init();
    loadTournaments();
  }, []);

  const loadTournaments = async () => {
    try {
      const data = await tournamentService.getTournaments();
      setTournaments(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);

    try {
      const tournament = await tournamentService.createTournament(form);
      setShowCreate(false);
      setForm({ name: '', description: '', format: 'SINGLE_ELIMINATION', maxPlayers: 8 });
      navigate(`/tournament/${tournament.id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const formatLabels: Record<string, string> = {
    SINGLE_ELIMINATION: t('tournaments:form.singleElimination'),
    ROUND_ROBIN: t('tournaments:form.roundRobin'),
  };

  if (loading) {
    return (
      <div className="tournaments-page">
        <div className="tournaments-container">
          <BackButton />
          <h1 className="tournaments-title">{t('tournaments:title')}</h1>
          <p className="loading-text">{t('common:loading')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tournaments-page">
      <div className="tournaments-container">
        <BackButton />
        <PageHeader
          icon={Trophy}
          color="red"
          kicker={t('common:pageKicker.tournaments')}
          title={t('tournaments:title')}
          actions={user && (
            <button
              className="btn-create"
              onClick={() => setShowCreate(!showCreate)}
            >
              {showCreate ? t('tournaments:cancel') : t('tournaments:create')}
            </button>
          )}
        />

        {error && <div className="tournament-error">{error}</div>}

        {/* Formulario de creacin */}
        {showCreate && (
          <form className="tournament-create-form" onSubmit={handleCreate}>
            <h3>{t('tournaments:newTournament')}</h3>
            <div className="form-group">
              <label>{t('tournaments:form.name')}</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t('tournaments:form.name')}
                required
                minLength={3}
                maxLength={100}
              />
            </div>
            <div className="form-group">
              <label>{t('tournaments:form.description')}</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={t('tournaments:form.description')}
                maxLength={500}
                rows={2}
              />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>{t('tournaments:form.format')}</label>
                <select
                  value={form.format}
                  onChange={(e) => setForm({ ...form, format: e.target.value })}
                >
                  <option value="SINGLE_ELIMINATION">{t('tournaments:form.singleElimination')}</option>
                </select>
              </div>
              <div className="form-group">
                <label>{t('tournaments:form.players')}</label>
                <select
                  value={form.maxPlayers}
                  onChange={(e) => setForm({ ...form, maxPlayers: parseInt(e.target.value) })}
                >
                  <option value={2}>2</option>
                  <option value={4}>4</option>
                  <option value={8}>8</option>
                  <option value={16}>16</option>
                  <option value={32}>32</option>
                </select>
              </div>
            </div>
            <button type="submit" disabled={creating}>
              {creating ? t('tournaments:form.creating') : t('tournaments:form.create')}
            </button>
          </form>
        )}

        {/* Lista de torneos */}
        {tournaments.length === 0 ? (
          <div className="tournament-empty">
            <div className="empty-icon"><Trophy size={48} weight="fill" /></div>
            <p>{t('tournaments:empty')}</p>
            <p className="empty-hint">{t('tournaments:emptyAction')}</p>
          </div>
        ) : (
          <div className="tournament-list">
            {tournaments.map(tournament => (
              <Link
                key={tournament.id}
                to={`/tournament/${tournament.id}`}
                className="tournament-card"
              >
                <div className="tournament-card-header">
                  <h3 className="tournament-card-title">{tournament.name}</h3>
                  <span className={`tournament-status status-${tournament.status.toLowerCase()}`}>
                    {tournament.status === 'REGISTRATION' && <><ClipboardText size={16} weight="fill" /> {t('tournaments:status.registration')}</>}
                    {tournament.status === 'IN_PROGRESS' && <><Sword size={16} weight="fill" /> {t('tournaments:status.ongoing')}</>}
                    {tournament.status === 'FINISHED' && <><Trophy size={16} weight="fill" /> {t('tournaments:status.finished')}</>}
                    {!['REGISTRATION', 'IN_PROGRESS', 'FINISHED'].includes(tournament.status) && tournament.status}
                  </span>
                </div>
                <div className="tournament-card-body">
                  <div className="tournament-info">
                    <span className="info-item">
                      <Users size={16} weight="fill" /> {tournament.playerCount || 0}/{tournament.maxPlayers}
                    </span>
                    <span className="info-item">
                      <GameController size={16} weight="fill" /> {formatLabels[tournament.format] || tournament.format}
                    </span>
                  </div>
                  {tournament.description && (
                    <p className="tournament-desc">{tournament.description}</p>
                  )}
                </div>
                <div className="tournament-card-footer">
                  <span className="tournament-creator">
                    {t('tournaments:by', { name: tournament.creator?.username || t('tournaments:bracket.anonymous') })}
                  </span>
                  <span className="tournament-action">
                    {tournament.status === 'REGISTRATION' ? t('tournaments:actions.join') : t('tournaments:actions.view')}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default TournamentsPage;
