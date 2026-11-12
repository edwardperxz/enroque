import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { friendService } from '../../services/friendService';

interface FriendInviteModalProps {
  friend: {
    id: string;
    /** Id del usuario; en la lista de amigos `id` es el de la amistad. */
    userId?: string;
    username: string;
  };
  onClose: () => void;
}

type InviteState = 'idle' | 'sending' | 'error';

/**
 * Invitar a un amigo: se crea una sala privada, se le avisa por socket (le llega una
 * notificación con enlace a la sala) y el anfitrión pasa a la sala de espera, que ya
 * arranca la partida cuando el amigo entra.
 */
export const FriendInviteModal: React.FC<FriendInviteModalProps> = ({ friend, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [inviteState, setInviteState] = useState<InviteState>('idle');

  const handleSendInvite = async () => {
    setInviteState('sending');
    try {
      const roomCode = await friendService.challengeFriend(friend.userId ?? friend.id);
      onClose();
      navigate(`/rooms/${roomCode}/waiting`);
    } catch {
      setInviteState('error');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-card modal-invite"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-modal-title"
      >
        <h2 className="modal-title" id="invite-modal-title">{t('friends:inviteModal.title')}</h2>

        <div className="invite-modal-content">
          <div className="invite-friend-info">
            <div className="friend-avatar-large" aria-hidden="true">
              {friend.username.charAt(0).toUpperCase()}
            </div>
            <span className="invite-friend-name">{friend.username}</span>
          </div>

          {inviteState === 'sending' ? (
            <div className="invite-status" role="status">
              <div className="modal-spinner" />
              <p>{t('friends:inviteModal.sending')}</p>
            </div>
          ) : (
            <>
              <p className="invite-hint">{t('friends:inviteModal.hint')}</p>
              {inviteState === 'error' && (
                <p className="invite-status declined" role="alert">{t('friends:inviteModal.error')}</p>
              )}
              <button className="modal-btn modal-btn-primary" onClick={handleSendInvite}>
                {t('friends:inviteModal.sendInvite')}
              </button>
            </>
          )}
        </div>

        <button className="modal-close" onClick={onClose} aria-label={t('friends:inviteModal.close')}>
          &times;
        </button>
      </div>
    </div>
  );
};

export default FriendInviteModal;
