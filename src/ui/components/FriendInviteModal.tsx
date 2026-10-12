import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import socketService from '../../services/socketService';

interface FriendInviteModalProps {
  friend: {
    id: string;
    username: string;
  };
  onClose: () => void;
}

type InviteState = 'selecting' | 'sending' | 'sent' | 'accepted' | 'declined';
type MatchType = 'private' | 'ranked';

export const FriendInviteModal: React.FC<FriendInviteModalProps> = ({ friend, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [inviteState, setInviteState] = useState<InviteState>('selecting');
  const [matchType, setMatchType] = useState<MatchType>('private');
  const [roomId, setRoomId] = useState<string | null>(null);

  useEffect(() => {
    const handleInviteAccepted = (data: any) => {
      if (data.toUserId === friend.id || data.fromUserId === friend.id) {
        setInviteState('accepted');
        if (data.roomId) {
          setRoomId(data.roomId);
        }
      }
    };

    const handleInviteDeclined = (data: any) => {
      if (data.toUserId === friend.id || data.fromUserId === friend.id) {
        setInviteState('declined');
      }
    };

    const handleInviteReceived = (data: any) => {
      // If we receive an invite, navigate to the room if it's from this friend
      if (data.fromUserId === friend.id && data.roomId) {
        setRoomId(data.roomId);
        navigate(`/game/${data.roomId}`);
        onClose();
      }
    };

    socketService.on('game:invite-accepted', handleInviteAccepted);
    socketService.on('game:invite-declined', handleInviteDeclined);
    socketService.on('game:invite-received', handleInviteReceived);

    return () => {
      socketService.off('game:invite-accepted', handleInviteAccepted);
      socketService.off('game:invite-declined', handleInviteDeclined);
      socketService.off('game:invite-received', handleInviteReceived);
    };
  }, [friend.id, navigate, onClose]);

  const handleSendInvite = () => {
    setInviteState('sending');
    if (socketService.isConnected()) {
      socketService['socket']?.emit('game:invite', {
        toUserId: friend.id,
        matchType,
      });
      setInviteState('sent');
    } else {
      setInviteState('selecting');
    }
  };

  const handleGoToGame = () => {
    if (roomId) {
      navigate(`/game/${roomId}`);
    }
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card modal-invite" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{t('friends:inviteModal.title')}</h2>

        <div className="invite-modal-content">
          <div className="invite-friend-info">
            <div className="friend-avatar-large">
              {friend.username.charAt(0).toUpperCase()}
            </div>
            <span className="invite-friend-name">{friend.username}</span>
          </div>

          {inviteState === 'selecting' && (
            <>
              <div className="game-type-selector">
                <label className="selector-label">{t('friends:inviteModal.matchType')}</label>
                <div className="selector-options">
                  <button
                    className={`selector-option ${matchType === 'private' ? 'active' : ''}`}
                    onClick={() => setMatchType('private')}
                  >
                    {t('friends:inviteModal.privateGame')}
                  </button>
                  <button
                    className={`selector-option ${matchType === 'ranked' ? 'active' : ''}`}
                    onClick={() => setMatchType('ranked')}
                  >
                    {t('friends:inviteModal.rankedGame')}
                  </button>
                </div>
              </div>
              <button
                className="modal-btn modal-btn-primary"
                onClick={handleSendInvite}
              >
                {t('friends:inviteModal.sendInvite')}
              </button>
            </>
          )}

          {inviteState === 'sending' && (
            <div className="invite-status">
              <div className="modal-spinner" />
              <p>{t('friends:inviteModal.sending')}</p>
            </div>
          )}

          {inviteState === 'sent' && (
            <div className="invite-status">
              <div className="status-icon sending">&#128232;</div>
              <p>{t('friends:inviteModal.sent')} {friend.username}</p>
              <p className="invite-hint">{t('friends:inviteModal.waitingResponse')}</p>
            </div>
          )}

          {inviteState === 'accepted' && (
            <div className="invite-status accepted">
              <div className="status-icon accepted">&#10004;</div>
              <p>{friend.username} {t('friends:inviteModal.accepted')}</p>
              <button className="modal-btn modal-btn-primary" onClick={handleGoToGame}>
                {t('friends:inviteModal.goToGame')}
              </button>
            </div>
          )}

          {inviteState === 'declined' && (
            <div className="invite-status declined">
              <div className="status-icon declined">&#10008;</div>
              <p>{friend.username} {t('friends:inviteModal.rejected')}</p>
              <button className="modal-btn" onClick={onClose}>
                {t('friends:inviteModal.close')}
              </button>
            </div>
          )}
        </div>

        <button className="modal-close" onClick={onClose}>
          &times;
        </button>
      </div>
    </div>
  );
};

export default FriendInviteModal;
