import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import friendService, { FriendUser, FriendshipRequest } from '../../services/friendService';
import FriendInviteModal from '../components/FriendInviteModal';
import { soundManager } from '../../services/soundManager';
import { Users, Envelope, MagnifyingGlass } from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';

type TabType = 'friends' | 'requests' | 'search';

export const FriendsPage: React.FC = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<TabType>('friends');
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [pendingRequests, setPendingRequests] = useState<FriendshipRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendUser[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<FriendUser | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    soundManager.init();
  }, []);

  const loadFriends = useCallback(async () => {
    try {
      const data = await friendService.getFriendsList();
      setFriends(data);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  const loadRequests = useCallback(async () => {
    try {
      const data = await friendService.getPendingRequests();
      setPendingRequests(data);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadFriends();
    loadRequests();
  }, [loadFriends, loadRequests]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (searchQuery.length >= 2) {
        setLoading(true);
        try {
          const data = await friendService.searchUsers(searchQuery);
          setSearchResults(data);
        } catch {
          setSearchResults([]);
        } finally {
          setLoading(false);
        }
      } else {
        setSearchResults([]);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSendRequest = async (username: string) => {
    setError('');
    setSuccess('');
    try {
      await friendService.sendFriendRequest(username);
      setSuccess(t('friends:messages.requestSent', { name: username }).replace('{{name}}', username));
      setSearchResults((prev) => prev.filter((u) => u.username !== username));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAcceptRequest = async (friendshipId: string) => {
    setError('');
    setSuccess('');
    try {
      await friendService.acceptFriendRequest(friendshipId);
      setSuccess(t('friends:messages.requestAccepted'));
      await Promise.all([loadFriends(), loadRequests()]);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRejectRequest = async (friendshipId: string) => {
    setError('');
    setSuccess('');
    try {
      await friendService.rejectFriendRequest(friendshipId);
      setSuccess(t('friends:messages.requestRejected'));
      await loadRequests();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRemoveFriend = async (friendshipId: string, username: string) => {
    if (!window.confirm(t('friends:messages.removeConfirm', { name: username }))) return;

    setError('');
    setSuccess('');
    try {
      await friendService.removeFriend(friendshipId);
      setSuccess(`${username} ${t('friends:messages.requestRejected')}`);
      await loadFriends();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const getInitial = (username: string): string => {
    return username.charAt(0).toUpperCase();
  };

  return (
    <div className="dashboard-page friends-page">
      <BackButton />
      <PageHeader icon={Users} color="green" kicker={t('common:pageKicker.friends')} title={t('friends:title')} />

      {error && (
        <div className="dashboard-error" role="alert">
          <span>{error}</span>
          <button onClick={() => setError('')} className="error-close">&times;</button>
        </div>
      )}

      {success && (
        <div className="friends-success" role="alert">
          <span>{success}</span>
          <button onClick={() => setSuccess('')} className="error-close">&times;</button>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="friends-tabs">
        <button
          className={`friends-tab ${activeTab === 'friends' ? 'active' : ''}`}
          onClick={() => setActiveTab('friends')}
        >
          {t('friends:tabs.friends')}
        </button>
        <button
          className={`friends-tab ${activeTab === 'requests' ? 'active' : ''}`}
          onClick={() => setActiveTab('requests')}
        >
          {t('friends:tabs.requests')}
          {pendingRequests.length > 0 && (
            <span className="friends-tab-badge">{pendingRequests.length}</span>
          )}
        </button>
        <button
          className={`friends-tab ${activeTab === 'search' ? 'active' : ''}`}
          onClick={() => setActiveTab('search')}
        >
          {t('friends:tabs.search')}
        </button>
      </div>

      {/* Tab Content */}
      <div className="tab-content">
        {/* Tab: Amigos */}
        {activeTab === 'friends' && (
          <div className="tab-pane">
            {friends.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon"><Users size={64} weight="fill" /></div>
                <h3>{t('friends:empty.noFriends')}</h3>
                <p>{t('friends:empty.addFriends')}</p>
                <button
                  className="btn-primary"
                  onClick={() => setActiveTab('search')}
                >
                  {t('friends:actions.addFriend')}
                </button>
              </div>
            ) : (
              <div className="friend-list">
                {friends.map((friend) => (
                  <div key={friend.id} className="friend-list-item">
                    <div className="friend-avatar">
                      {getInitial(friend.username)}
                    </div>
                    <div className="friend-info">
                      <div className="friend-name-row">
                        <span className="friend-name">{friend.username}</span>
                        <span className={`online-indicator ${friend.online ? 'online' : 'offline'}`} />
                      </div>
                      <span className="friend-rating">Rating: {friend.rating}</span>
                    </div>
                    <div className="friend-actions">
                      <button
                        className="btn-primary btn-sm"
                        onClick={() => setSelectedFriend(friend)}
                      >
                        {t('friends:actions.inviteToGame')}
                      </button>
                      <button
                        className="btn-danger btn-sm"
                        onClick={() => handleRemoveFriend(friend.id, friend.username)}
                      >
                        {t('friends:actions.remove')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Solicitudes */}
        {activeTab === 'requests' && (
          <div className="tab-pane">
            {pendingRequests.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon"><Envelope size={64} weight="fill" /></div>
                <h3>{t('friends:empty.noRequests')}</h3>
                <p>{t('friends:empty.searchPlayers')}</p>
              </div>
            ) : (
              <div className="request-list">
                {pendingRequests.map((req) => {
                  const sender = req.fromUser;
                  return (
                    <div key={req.id} className="request-item">
                      <div className="friend-avatar">
                        {getInitial(sender.username)}
                      </div>
                      <div className="friend-info">
                        <span className="friend-name">{sender.username}</span>
                        <span className="friend-rating">Rating: {sender.rating}</span>
                      </div>
                      <div className="request-actions">
                        <button
                          className="btn-primary btn-sm"
                          onClick={() => handleAcceptRequest(req.id)}
                        >
                          {t('friends:actions.accept')}
                        </button>
                        <button
                          className="btn-secondary btn-sm"
                          onClick={() => handleRejectRequest(req.id)}
                        >
                          {t('friends:actions.reject')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab: Buscar */}
        {activeTab === 'search' && (
          <div className="tab-pane">
            <div className="search-bar">
              <input
                type="text"
                className="search-input"
                placeholder={t('friends:tabs.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {loading && (
              <div className="search-loading">{t('common:loading', { defaultValue: 'Buscando...' })}</div>
            )}

            {!loading && searchResults.length === 0 && searchQuery.length >= 2 && (
              <div className="empty-state">
                <div className="empty-state-icon"><MagnifyingGlass size={64} weight="fill" /></div>
                <h3>{t('common:empty.noData')}</h3>
                <p>{t('friends:empty.searchPlayers')}</p>
              </div>
            )}

            {!loading && searchResults.length > 0 && (
              <div className="search-results">
                {searchResults.map((user) => (
                  <div key={user.id} className="request-item">
                    <div className="friend-avatar">
                      {getInitial(user.username)}
                    </div>
                    <div className="friend-info">
                      <span className="friend-name">{user.username}</span>
                      <span className="friend-rating">Rating: {user.rating}</span>
                    </div>
                    <div className="request-actions">
                      <button
                        className="btn-primary btn-sm"
                        onClick={() => handleSendRequest(user.username)}
                      >
                        {t('friends:actions.addFriend')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && searchQuery.length < 2 && (
              <div className="empty-state">
                <div className="empty-state-icon"><Users size={64} weight="fill" /></div>
                <h3>{t('friends:empty.searchPlayers')}</h3>
                <p>{t('friends:empty.searchPlayers')}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Friend Invite Modal */}
      {selectedFriend && (
        <FriendInviteModal
          friend={selectedFriend}
          onClose={() => setSelectedFriend(null)}
        />
      )}
    </div>
  );
};

export default FriendsPage;
