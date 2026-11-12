import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { tournamentService, Tournament, TournamentMatch, TournamentParticipant } from '../../services/tournamentService';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { CheckCircle, Star, XCircle, Check } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';
import { PageHeader } from '../components/PageHeader';
import { Trophy } from '@phosphor-icons/react';

export function TournamentBracketPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    soundManager.init();
    if (id) loadTournament();
  }, [id]);

  const loadTournament = async () => {
    if (!id) return;
    try {
      const data = await tournamentService.getTournament(id);
      setTournament(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!id) return;
    setJoining(true);
    setError(null);
    try {
      await tournamentService.joinTournament(id);
      await loadTournament();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleStart = async () => {
    if (!id) return;
    try {
      const data = await tournamentService.startTournament(id);
      setTournament(data);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStartMatch = async (matchId: string) => {
    if (!id) return;
    try {
      const { roomCode } = await tournamentService.startMatch(id, matchId);
      // La sala de espera guarda la sesión de sala y arranca la partida al entrar los jugadores
      navigate(`/rooms/${roomCode}/waiting`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="tournament-bracket-page">
        <div className="bracket-container">
          <p>{t('tournaments:bracket.loading')}</p>
        </div>
      </div>
    );
  }

  if (!tournament) {
    return (
      <div className="tournament-bracket-page">
        <div className="bracket-container">
          <p>{t('tournaments:bracket.notFound')}</p>
          <BackButton to="/tournaments" />
        </div>
      </div>
    );
  }

  const isCreator = user && tournament.createdBy === user.id;
  const isParticipant = tournament.participants?.some(
    (p: TournamentParticipant) => p.userId === user?.id
  );
  const playerCount = tournament.participants?.length || 0;

  // Agrupar partidas por ronda
  const matchesByRound = (tournament.matches || []).reduce<Record<number, TournamentMatch[]>>(
    (acc, match) => {
      if (!acc[match.round]) acc[match.round] = [];
      acc[match.round].push(match);
      return acc;
    },
    {}
  );

  const totalRounds = Math.ceil(Math.log2(tournament.maxPlayers));

  const getRoundName = (round: number, totalRounds: number) => {
    const distanceFromFinal = totalRounds - round;
    if (distanceFromFinal === 0) return t('tournaments:bracket.final');
    if (distanceFromFinal === 1) return t('tournaments:bracket.semifinal');
    return `${t('tournaments:bracket.round')} ${round}`;
  };

  const getPlayerName = (userId: string | null) => {
    if (!userId) return t('tournaments:bracket.tbd');
    const participant = tournament.participants?.find(
      (p: TournamentParticipant) => p.userId === userId
    );
    return participant?.user?.username || 'Jugador';
  };

  return (
    <div className="tournament-bracket-page">
      <div className="bracket-container">
        <div className="bracket-header">
          <BackButton to="/tournaments" />
          <PageHeader
            icon={Trophy}
            color="red"
            kicker={t('common:pageKicker.bracket')}
            title={tournament.name}
            actions={
              <span className={`bracket-status status-${tournament.status.toLowerCase()}`}>
                {tournament.status === 'REGISTRATION' && t('tournaments:status.registration')}
                {tournament.status === 'IN_PROGRESS' && t('tournaments:status.ongoing')}
                {tournament.status === 'FINISHED' && t('tournaments:status.finished')}
              </span>
            }
          />
        </div>

        {error && <div className="tournament-error">{error}</div>}

        {/* Info del torneo */}
        <div className="bracket-info">
          <div className="info-stat">
            <span className="stat-value">{playerCount}/{tournament.maxPlayers}</span>
            <span className="stat-label">{t('tournaments:bracket.participants')}</span>
          </div>
          <div className="info-stat">
            <span className="stat-value">{tournament.format === 'SINGLE_ELIMINATION' ? t('tournaments:form.singleElimination') : t('tournaments:form.roundRobin')}</span>
            <span className="stat-label">{t('tournaments:form.format')}</span>
          </div>
        </div>

        {/* Acciones */}
        {tournament.status === 'REGISTRATION' && (
          <div className="bracket-actions">
            {!isParticipant && user && (
              <button onClick={handleJoin} disabled={joining || playerCount >= tournament.maxPlayers}>
                {joining ? t('tournaments:bracket.joining') : t('tournaments:bracket.joinTournament')}
              </button>
            )}
            {isParticipant && (
              <p className="participant-msg"><CheckCircle size={18} weight="fill" /> {t('tournaments:bracket.enrolled')}</p>
            )}
            {isCreator && (
              <button className="btn-start" onClick={handleStart} disabled={playerCount < 2}>
                {t('tournaments:bracket.startTournament')}
              </button>
            )}
          </div>
        )}

        {/* Lista de participantes */}
        {tournament.participants && tournament.participants.length > 0 && (
          <div className="participants-section">
            <h3>{t('tournaments:bracket.participants')} ({playerCount})</h3>
            <div className="participants-list">
              {tournament.participants
                .sort((a: TournamentParticipant, b: TournamentParticipant) => a.seed - b.seed)
                .map((p: TournamentParticipant) => (
                  <div key={p.userId} className={`participant-item ${p.eliminated ? 'eliminated' : ''}`}>
                    <span className="participant-seed">#{p.seed}</span>
                    <span className="participant-name">{p.user?.username || 'Jugador'}</span>
                    <span className="participant-rating"><Star size={14} weight="fill" /> {p.user?.rating ?? 0}</span>
                    <span className="participant-record">
                      {p.wins}V - {p.losses}D
                    </span>
                    {p.eliminated && <span className="eliminated-badge"><XCircle size={16} weight="fill" /> Eliminado</span>}
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Bracket */}
        {tournament.status === 'IN_PROGRESS' || tournament.status === 'FINISHED' ? (
          <div className="bracket-section">
            <h3>{t('tournaments:bracket.bracket')}</h3>
            <div className="bracket">
              {Object.entries(matchesByRound)
                .sort(([a], [b]) => parseInt(a) - parseInt(b))
                .map(([round, matches]) => (
                  <div key={round} className="bracket-round">
                    <h4 className="round-title">
                      {getRoundName(parseInt(round), totalRounds)}
                    </h4>
                    <div className="round-matches">
                      {matches.map(match => (
                        <div key={match.id} className={`bracket-match match-${match.status.toLowerCase()}`}>
                          <div className={`match-player ${match.winnerId === match.player1Id ? 'winner' : ''}`}>
                            <span className="player-name">
                              {getPlayerName(match.player1Id)}
                            </span>
                            {match.winnerId === match.player1Id && <span className="winner-badge"><Check size={14} weight="bold" /></span>}
                          </div>
                          <div className={`match-player ${match.winnerId === match.player2Id ? 'winner' : ''}`}>
                            <span className="player-name">
                              {getPlayerName(match.player2Id)}
                            </span>
                            {match.winnerId === match.player2Id && <span className="winner-badge"><Check size={14} weight="bold" /></span>}
                          </div>
                          {match.status === 'PENDING' && match.player1Id && match.player2Id && isParticipant && (
                            <button
                              className="btn-play-match"
                              onClick={() => handleStartMatch(match.id)}
                            >
                              {t('tournaments:bracket.play')}
                            </button>
                          )}
                          {match.status === 'BYE' && (
                            <span className="bye-label">BYE</span>
                          )}
                          {match.roomCode && match.status === 'IN_PROGRESS' && (
                            <button
                              className="btn-play-match"
                              onClick={() => navigate(`/rooms/${match.roomCode}/waiting`)}
                            >
                              {t('tournaments:bracket.goToMatch')}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default TournamentBracketPage;
